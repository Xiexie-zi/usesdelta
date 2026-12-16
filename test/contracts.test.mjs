import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contract, changes } from '../src/contracts.mjs'
import { analyze, bundle, exitStatus } from '../src/engine.mjs'
import { demo, library } from '../src/examples.mjs'
import { format } from '../src/report.mjs'
import { LIMIT } from '../src/yaml.mjs'

const action = (body = '', using = 'node24') => 'runs: {using: ' + using + '}\n' + body
const wf = (body) => 'on:\n  workflow_call:\n' + body
const rules = (a, b) => changes(contract(a), contract(b)).map((d) => d.rule)
const simple = action('inputs:\n  channel: {description: "Where"}\n')
const removed = action()

test('pinned Codecov interface example flags two keys and one runtime', () => {
  const r = analyze(demo())
  assert.deepEqual(r.counts, { impact: 2, review: 1, unused: 15, info: 11 })
  assert.deepEqual(
    r.changes.slice(0, 3).map((d) => [d.name, d.sites[0].line]),
    [
      ['gcov', 10],
      ['gcov_include', 11],
      ['using', 7],
    ],
  )
})

test('provider comparison covers all potential breaks without inventing calls', () => {
  const r = analyze({ before: simple, after: removed })
  assert.equal(r.mode, 'provider')
  assert.equal(r.matched, 0)
  assert.equal(r.changes[0].status, 'impact')
  assert.deepEqual(r.changes[0].sites, [])
  assert.equal(r.changes[0].beforeLine, 3)
})

test('field case and description changes do not trigger breaks', () => {
  assert.deepEqual(rules(simple, simple.replace('channel', 'CHANNEL').replace('Where', 'Elsewhere')), [])
})

test('typed input, required secret and output consumer are independently visible', () => {
  const r = analyze(library)
  assert.deepEqual(
    r.changes.map((d) => [d.rule, d.sites[0].line]),
    [
      ['input.type', 6],
      ['secret.required-added', 4],
      ['output.removed', 13],
    ],
  )
  assert.deepEqual(r.counts, { impact: 3, review: 0, unused: 0, info: 0 })
})

test('workflow_call accepts scalar and list forms', () => {
  for (const form of [
    'on: workflow_call',
    'on: [push, workflow_call]',
    'on: {workflow_call: null}',
    '"on":\n  workflow_call:',
  ]) {
    assert.equal(contract(form).kind, 'workflow')
  }
})

test('new required fields and tightened optional inputs', () => {
  const final = action('inputs: {channel: {required: true}, url: {required: "true"}}')
  assert.deepEqual(rules(simple, final), ['input.required', 'input.required-added'])
  assert.deepEqual(rules(final, simple), ['input.relaxed', 'input.removed'])
})

test('optional fields and fields with defaults are not mandatory', () => {
  assert.deepEqual(
    rules(removed, action('inputs: {tier: {required: true, default: staging}}\noutputs: {newValue: {}}')),
    ['input.added', 'output.added'],
  )
})

test('a removed default on a required input tightens the interface', () => {
  assert.deepEqual(
    rules(action('inputs: {x: {required: true, default: old}}'), action('inputs: {x: {required: true}}')),
    ['input.required'],
  )
})

test('default for a boolean workflow input is implicitly false', () => {
  const initial = wf('    inputs: {armed: {type: boolean}}')
  assert.deepEqual(rules(initial, wf('    inputs: {armed: {type: boolean, default: false}}')), [])
  assert.deepEqual(rules(initial, wf('    inputs: {armed: {type: boolean, default: true}}')), [
    'input.default',
  ])
})

test('deprecation and runtime require review', () => {
  assert.deepEqual(rules(simple, action('inputs: {channel: {deprecationMessage: obsolete}}', 'composite')), [
    'input.deprecated',
    'runtime.changed',
  ])
})

test('metadata errors are never returned as zero changes', () => {
  const cases = [
    '',
    'name: broken',
    'on: push',
    'runs: []',
    'runs: {using: ruby}',
    '---\nx: y\n---\nx: y',
    action('inputs: {a: {}, a: {}}'),
    action('inputs: {a: {}, A: {}}'),
    action('inputs: {x: {required: sometimes}}'),
    action('inputs: [one]'),
    action('inputs: {x: &data {}, y: *data}'),
    action('inputs: {x: {default: []}}'),
    action('inputs: {bad.name: {}}'),
    action('on: workflow_call'),
    wf('    inputs: {field: {type: list}}'),
    'a'.repeat(LIMIT + 1),
  ]
  for (const c of cases) assert.throws(() => contract(c), undefined, c.slice(0, 100))
  assert.throws(() => rules(simple, wf('    inputs: {}')), /Cannot compare/)
})

test('types, secret changes and optional outputs do not disclose values', () => {
  const sample = bundle([
    analyze({
      before: action('inputs: {region: {default: PRIVATE_A}}'),
      after: action('inputs: {region: {default: PRIVATE_B}}'),
    }),
  ])
  for (const type of ['json', 'text', 'markdown']) {
    const msg = format(sample, { format: type, all: true })
    assert.doesNotMatch(msg, /PRIVATE_/)
    assert.match(msg, /region/)
  }
})

test('redacts YAML snippets on a malformed file', () => {
  assert.throws(
    () => contract('inputs: [unclosed PRIVATE_LITERAL'),
    (e) => !e.message.includes('PRIVATE_LITERAL'),
  )
})

test('thresholds and partial scans have independent exit statuses', () => {
  const r = bundle([analyze(demo())])
  assert.equal(exitStatus(r), 1)
  assert.equal(exitStatus(r, 'never'), 0)
  const warning = bundle([analyze({ before: action('', 'node20'), after: action() })])
  assert.equal(exitStatus(warning), 0)
  assert.equal(exitStatus(warning, 'review'), 1)
  assert.equal(exitStatus(bundle([], [{ file: 'ci.yml', message: 'error' }]), 'never'), 2)
})
