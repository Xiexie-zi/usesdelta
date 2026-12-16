import { parseDocument, LineCounter, isMap, isSeq, isScalar, isAlias, visit } from 'yaml'

export const LIMIT = 1024 * 1024

export function readYaml(source) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('Expected a non-empty YAML document.')
  if (new TextEncoder().encode(source).byteLength > LIMIT) throw new Error('YAML file exceeds 1 MiB.')
  const lines = new LineCounter()
  const doc = parseDocument(source, { lineCounter: lines, prettyErrors: false, logLevel: 'error' })
  const line = (node) => lines.linePos(node?.range?.[0] ?? 0).line
  const problem = doc.errors[0] || doc.warnings[0]
  if (problem)
    throw new Error(
      'Invalid or unsupported YAML at line ' +
        lines.linePos(problem.pos?.[0] || 0).line +
        ' (' +
        problem.code +
        ').',
    )
  if (!isMap(doc.contents)) throw new Error('Expected a YAML mapping at the top level.')
  let count = 0
  visit(doc, (key, node, parents) => {
    if (++count > 65000 || parents.length > 96)
      throw new Error('YAML structure is too large or deeply nested.')
    if (isAlias(node))
      throw new Error('YAML aliases are not supported. Expand the alias at line ' + line(node) + '.')
    if (key === 'key' && (!isScalar(node) || node.value === '<<')) {
      throw new Error('Unsupported mapping key at line ' + line(node) + '.')
    }
  })
  return { root: doc.contents, line, lines, source }
}

export function field(node, key) {
  return isMap(node) ? node.get(key, true) : undefined
}

export function scalar(node, what = 'field') {
  if (!isScalar(node)) throw new Error('Expected a scalar for ' + what + '.')
  return node.value
}

export function pairs(node, label, optional = true) {
  if (optional && (node === undefined || (isScalar(node) && node.value === null))) return []
  if (!isMap(node)) throw new Error('Expected a mapping for ' + label + '.')
  return node.items
}

export function list(node, label) {
  if (!isSeq(node)) throw new Error('Expected a sequence for ' + label + '.')
  return node.items
}

export function nameOf(node, label) {
  const value = scalar(node, label)
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(value)) {
    throw new Error('Invalid ' + label + ' identifier.')
  }
  return value
}

export function insert(map, key, value) {
  const normalized = key.toLowerCase()
  if (map.has(normalized)) throw new Error('Duplicate case-insensitive identifier: ' + key)
  map.set(normalized, value)
}
