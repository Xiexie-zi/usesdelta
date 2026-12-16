import { isMap, isSeq, isScalar } from 'yaml'
import { readYaml, pairs, field, scalar, insert, nameOf } from './yaml.mjs'

const groups = ['inputs', 'secrets', 'outputs']

function asBoolean(node, name) {
  if (node === undefined) return false
  const value = String(scalar(node, name)).toLowerCase()
  if (!['true', 'false'].includes(value)) throw new Error('Expected true or false for ' + name + '.')
  return value === 'true'
}

function parseGroup(doc, parent, group, workflow) {
  const result = new Map()
  for (const { key, value } of pairs(field(parent, group), group)) {
    const name = nameOf(key, group)
    if (!isMap(value)) throw new Error('Expected a mapping for ' + group + '.' + name + '.')
    const item = { name, line: doc.line(key) }
    if (group !== 'outputs') item.required = asBoolean(field(value, 'required'), 'required')
    if (group === 'inputs') {
      if (workflow) {
        item.type = field(value, 'type')?.value
        if (!['boolean', 'number', 'string'].includes(item.type)) {
          throw new Error('Missing or invalid workflow input type for ' + name + '.')
        }
      }
      item.hasDefault = value.has('default')
      // Only compare defaults internally. Never include the values in a finding.
      const defaultValue = item.hasDefault ? scalar(field(value, 'default'), 'default') : undefined
      const fallback = item.type === 'boolean' ? false : item.type === 'number' ? 0 : ''
      item.default = workflow ? (defaultValue ?? fallback) : String(defaultValue ?? '')
      item.deprecated = Boolean(field(value, 'deprecationMessage')?.value)
    }
    insert(result, name, item)
  }
  return result
}

export function callable(root) {
  const on = field(root, 'on')
  return isMap(on)
    ? on.has('workflow_call')
    : isSeq(on)
      ? on.items.some((n) => n?.value === 'workflow_call')
      : on?.value === 'workflow_call'
}

export function contract(source) {
  const doc = readYaml(source)
  const runs = field(doc.root, 'runs')
  const workflow = callable(doc.root)
  if (runs && workflow) throw new Error('Ambiguous file: found both runs and workflow_call.')
  if (!workflow && !runs)
    throw new Error('Expected action metadata (runs.using) or a reusable workflow (on.workflow_call).')
  let body = doc.root
  const result = { kind: workflow ? 'workflow' : 'action' }
  if (workflow) {
    body = field(field(doc.root, 'on'), 'workflow_call')
    pairs(body, 'workflow_call')
    result.line = doc.line(body || field(doc.root, 'on'))
  } else {
    const using = field(runs, 'using')
    if (!isScalar(using) || !/^(?:docker|composite|node[0-9]+)$/.test(using.value)) {
      throw new Error('Missing or unsupported runs.using runtime.')
    }
    result.runtime = using.value
    result.line = doc.line(using)
  }
  for (const group of groups) {
    result[group] = group === 'secrets' && !workflow ? new Map() : parseGroup(doc, body, group, workflow)
  }
  return result
}

function mandatory(v) {
  return v.required && !v.hasDefault
}

// A break refers to the published interface. It is not a prediction of the runner's exit status.
export function changes(before, after) {
  if (before.kind !== after.kind) throw new Error('Cannot compare an action with a reusable workflow.')
  const out = []
  for (const group of groups) {
    const singular = group.slice(0, -1)
    const left = before[group]
    const right = after[group]
    for (const name of new Set([...left.keys(), ...right.keys()])) {
      const a = left.get(name)
      const b = right.get(name)
      const emit = (rule, level, extra = {}) =>
        out.push({
          rule: singular + '.' + rule,
          level,
          group,
          name: (b || a).name,
          ...(a && { beforeLine: a.line }),
          ...(b && { afterLine: b.line }),
          ...extra,
        })
      if (!b) emit('removed', 'break')
      else if (!a) {
        if (mandatory(b)) emit('required-added', 'break')
        else emit('added', 'info')
      } else {
        if (a.type !== b.type) emit('type', 'break', { from: a.type, to: b.type })
        if (!mandatory(a) && mandatory(b)) emit('required', 'break')
        else if (mandatory(a) && !mandatory(b)) emit('relaxed', 'info')
        if (a.type === b.type && a.default !== b.default && !mandatory(b)) emit('default', 'review')
        if (!a.deprecated && b.deprecated) emit('deprecated', 'review')
      }
    }
  }
  if (before.runtime !== after.runtime) {
    out.push({
      rule: 'runtime.changed',
      group: 'runs',
      name: 'using',
      level: 'review',
      beforeLine: before.line,
      afterLine: after.line,
      from: before.runtime,
      to: after.runtime,
    })
  }
  return out
}
