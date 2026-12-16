import { isMap, isScalar, isSeq } from 'yaml'
import { readYaml, field, nameOf, pairs, list, insert } from './yaml.mjs'
import { reference } from './refs.mjs'

function given(doc, node, key) {
  const inputs = new Map()
  for (const entry of pairs(field(node, key), key)) {
    insert(inputs, nameOf(entry.key, key), doc.line(entry.key))
  }
  return inputs
}

// Read expression tokens only. A shell command that happens to contain "steps.x" is not a consumer.
function expressions(doc, root, domain) {
  const refs = []
  function walk(node) {
    if (isMap(node)) {
      for (const pair of node.items) walk(pair.value)
      return
    }
    if (isSeq(node)) {
      for (const item of node.items) walk(item)
      return
    }
    if (!isScalar(node) || typeof node.value !== 'string') return
    const single = node.type === 'QUOTE_SINGLE'
    const quoted = single || node.type === 'QUOTE_DOUBLE'
    const start = node.range[0] + Number(quoted)
    const raw = doc.source.slice(start, node.range[1] - Number(quoted))
    const source = single ? raw.replace(/''/g, "'") : raw
    const conditional = conditionals.has(node)
    const parts =
      conditional && !source.includes('$' + '{{')
        ? [{ 0: source, index: 0 }]
        : source.matchAll(/\$\{\{(?:'[^']*'|[^'}]|\}(?!\}))*\}\}/g)
    for (const expr of parts) {
      const text = expr[0]
      const re =
        /'(?:(?:'')|[^'])*'|(?<![\w.-])(steps|needs|jobs)\s*(?:\.\s*([\w-]+)|\[\s*'([\w-]+)'\s*\])\s*(?:\.\s*outputs(?![\w-])|\[\s*'outputs'\s*\])(?:\s*(?:\.\s*([\w-]+)|\[\s*'([\w-]+)'\s*\]))?/gi
      for (const match of text.matchAll(re)) {
        if (!match[1] || match[1].toLowerCase() !== domain) continue
        const index = expr.index + match.index
        // Convert decoded apostrophes back to YAML offsets for multiline expressions.
        const extra = single ? (source.slice(0, index).match(/'/g) || []).length : 0
        refs.push({
          id: (match[2] || match[3]).toLowerCase(),
          key: (match[4] || match[5] || '*').toLowerCase(),
          line: doc.lines.linePos(start + index + extra).line,
        })
      }
      if (/\b(?:needs|steps|jobs)(?:\s*\.\s*\*|\s*\[\s*[^'\s])\s*/i.test(text)) {
        const dynamic = new RegExp('\\b' + domain + '(?:\\s*\\.\\s*\\*|\\s*\\[\\s*[^\\x27\\s])', 'i')
        if (dynamic.test(text)) refs.push({ id: '*', key: '*', line: doc.line(node) })
      }
    }
  }
  // An if condition may omit the expression delimiters. Exclude unrelated strings.
  const conditionals = new Set()
  function conditions(node) {
    if (isMap(node)) {
      if (node.has('if')) conditionals.add(field(node, 'if'))
      for (const pair of node.items) conditions(pair.value)
    } else if (isSeq(node)) node.items.forEach(conditions)
  }
  conditions(root)
  walk(root)
  return refs
}

export function calls(source, file = 'workflow.yml') {
  const doc = readYaml(source)
  const root = doc.root
  const callers = []
  const jobRefs = [...expressions(doc, root, 'needs'), ...expressions(doc, root, 'jobs')]
  function capture(node, job, id, kind, refs) {
    const uses = field(node, 'uses')
    if (!uses) return
    if (!isScalar(uses) || typeof uses.value !== 'string')
      throw new Error('Invalid uses at line ' + doc.line(uses) + '.')
    if (uses.value.startsWith('docker://')) return
    // './' refers to the action in the repository root and has no version to resolve.
    const target = uses.value === './' ? { path: './', ref: null } : reference(uses.value)
    const inherit = field(node, 'secrets')?.value === 'inherit'
    const outputs = new Map()
    if (id)
      for (const ref of refs) {
        if (ref.id !== '*' && ref.id !== id.toLowerCase()) continue
        if (!outputs.has(ref.key)) outputs.set(ref.key, new Set())
        outputs.get(ref.key).add(ref.line)
      }
    callers.push({
      ...target,
      file,
      job,
      id,
      kind,
      line: doc.line(uses),
      inputs: given(doc, node, 'with'),
      secrets: inherit ? new Map() : given(doc, node, 'secrets'),
      inherit,
      outputs,
    })
  }
  function steps(node, name, scope) {
    const items = field(node, 'steps')
    if (!items) return
    const refs = expressions(doc, scope, 'steps')
    const seen = new Set()
    for (const step of list(items, 'steps')) {
      if (!isMap(step)) throw new Error('Expected a step mapping at line ' + doc.line(step) + '.')
      const id = step.has('id') ? nameOf(field(step, 'id'), 'step') : null
      if (id && seen.has(id.toLowerCase())) throw new Error('Duplicate step id: ' + id)
      if (id) seen.add(id.toLowerCase())
      capture(step, name, id, 'action', refs)
    }
  }
  const runs = field(root, 'runs')
  if (field(runs, 'using')?.value === 'composite') {
    steps(runs, 'composite', root)
  } else {
    for (const { key, value } of pairs(field(root, 'jobs'), 'jobs', false)) {
      const name = nameOf(key, 'job')
      if (!isMap(value)) throw new Error('Expected a mapping for job ' + name + '.')
      capture(value, name, name, 'workflow', jobRefs)
      steps(value, name, value)
    }
  }
  return callers
}

export function upgrades(beforeText, afterText, file) {
  const before = calls(beforeText, file)
  const after = calls(afterText, file)
  const key = (c) => [c.kind, c.job.toLowerCase(), c.path].join(':')
  const pairs = []
  const warnings = []
  const buckets = new Map()
  for (const c of before) {
    if (!c.ref) continue
    if (!buckets.has(key(c))) buckets.set(key(c), [])
    buckets.get(key(c)).push(c)
  }
  for (const [k, old] of buckets) {
    const next = after.filter((c) => key(c) === k)
    if (!next.length) continue
    const distinct = new Set(old.map((c) => c.ref))
    for (const c of next) {
      const prior = c.id && old.find((b) => b.id?.toLowerCase() === c.id.toLowerCase())
      const baseRef = prior?.ref || (distinct.size === 1 ? old[0].ref : null)
      if (!baseRef) {
        warnings.push({
          file,
          line: c.line,
          message: 'Ambiguous old versions for ' + c.path + '. Give each step a stable id.',
        })
      } else if (baseRef !== c.ref) pairs.push({ from: baseRef, to: c.ref, caller: c })
    }
  }
  return { pairs, warnings }
}
