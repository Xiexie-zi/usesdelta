import { calls, upgrades } from './callers.mjs'
import { changes, contract } from './contracts.mjs'
import { identity } from './refs.mjs'

function site(c, line, why, certainty) {
  return { file: c.file, line, job: c.job, step: c.kind === 'action' ? c.id : null, why, certainty }
}

function usesChange(change, c) {
  const key = change.name.toLowerCase()
  const reason = change.rule.split('.')[1]
  if (change.group === 'runs') return [site(c, c.line, 'runtime', 'review')]
  if (change.group === 'outputs') {
    if (reason !== 'removed') return []
    const exact = [...(c.outputs.get(key) || [])].map((n) => site(c, n, 'read', 'impact'))
    const maybe = [...(c.outputs.get('*') || [])].map((n) => site(c, n, 'dynamic', 'review'))
    return exact.concat(maybe)
  }
  if (change.group === 'secrets' && c.inherit && change.level !== 'info') {
    return [site(c, c.line, 'inherit', 'review')]
  }
  const line = c[change.group].get(key)
  if (line && ['removed', 'type', 'deprecated'].includes(reason)) {
    return [site(c, line, 'supplied', change.level === 'break' ? 'impact' : 'review')]
  }
  if (!line && ['required', 'required-added', 'default'].includes(reason)) {
    return [site(c, c.line, 'omitted', reason === 'default' ? 'review' : 'impact')]
  }
  return []
}

export function analyze({ before, after, target, workflows = [], selected, label = '' }) {
  const a = contract(before)
  const b = contract(after)
  const delta = changes(a, b)
  let clients = selected
  let name = target ? (target === './' ? './' : identity(target)) : null
  if (!clients && workflows.length) {
    const available = workflows
      .flatMap(({ text, file }) => calls(text, file))
      .filter((c) => c.kind === a.kind)
    if (!name) {
      const paths = [...new Set(available.map((c) => c.path))]
      if (paths.length !== 1) throw new Error('Specify one --uses owner/repo[/path] to match the caller.')
      name = paths[0]
    }
    clients = available.filter((c) => c.path === name)
  }
  if (clients && !clients.length)
    throw new Error('No matching caller found for this target and metadata kind.')
  if (clients?.some((c) => c.kind !== a.kind || (name && c.path !== name))) {
    throw new Error('Caller kind or path does not match the compared metadata.')
  }
  const counts = { impact: 0, review: 0, unused: 0, info: 0 }
  for (const d of delta) {
    d.sites = clients?.flatMap((c) => usesChange(d, c)) || []
    if (d.level === 'info') d.status = 'info'
    else if (!clients) d.status = d.level === 'break' ? 'impact' : 'review'
    else if (d.sites.some((s) => s.certainty === 'impact')) d.status = 'impact'
    else d.status = d.sites.length ? 'review' : 'unused'
    counts[d.status]++
  }
  const order = Object.keys(counts)
  delta.sort((x, y) => order.indexOf(x.status) - order.indexOf(y.status))
  return {
    target: name,
    label,
    kind: a.kind,
    mode: clients ? 'caller' : 'provider',
    matched: clients?.length || 0,
    counts,
    changes: delta,
  }
}

export function plan(patches) {
  const tasks = new Map()
  const warnings = []
  for (const { file, before, after } of patches) {
    try {
      const found = upgrades(before, after, file)
      warnings.push(...found.warnings)
      for (const { from, to, caller } of found.pairs) {
        const key = [caller.path, from, to].join(':')
        if (!tasks.has(key)) tasks.set(key, { path: caller.path, from, to, selected: [] })
        tasks.get(key).selected.push(caller)
      }
    } catch (err) {
      warnings.push({ file, message: err.message })
    }
  }
  return { tasks: [...tasks.values()], warnings }
}

export async function parallelMap(items, run, concurrency = 3) {
  const output = []
  let index = 0
  async function worker() {
    while (index < items.length) {
      const i = index++
      output[i] = await run(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, concurrency) }, worker))
  return output
}

export async function runPlan(patches, resolve) {
  const { tasks, warnings } = plan(patches)
  if (tasks.length > 32)
    throw new Error('Over 32 upgrades in one run. Split the comparison into smaller batches.')
  const entries = await parallelMap(tasks, async (task) => {
    const { path, from, to, selected } = task
    try {
      const [before, after] = await Promise.all([resolve(path, from), resolve(path, to)])
      const report = analyze({ before, after, target: path, label: from + ' → ' + to, selected })
      return { report: { ...report, refs: { from, to } } }
    } catch (err) {
      return {
        warning: { file: selected[0].file, line: selected[0].line, message: path + ' · ' + err.message },
      }
    }
  })
  return bundle(
    entries.flatMap((e) => e.report || []),
    warnings.concat(entries.flatMap((e) => e.warning || [])),
  )
}

export function bundle(reports, warnings = []) {
  const totals = { impact: 0, review: 0, unused: 0, info: 0 }
  for (const r of reports) for (const key of Object.keys(totals)) totals[key] += r.counts[key]
  return { schemaVersion: 1, reports, totals, warnings }
}

export function exitStatus(data, failOn = 'impact') {
  if (data.warnings.length) return 2
  if (failOn === 'never') return 0
  if (data.totals.impact || (failOn === 'review' && data.totals.review)) return 1
  return 0
}
