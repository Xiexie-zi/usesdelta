import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calls, upgrades } from '../src/callers.mjs'
import { library } from '../src/examples.mjs'
import { analyze, bundle, runPlan, exitStatus } from '../src/engine.mjs'
import { format } from '../src/report.mjs'

const before = 'runs: {using: node20}\ninputs: {removed: {}, active: {default: old}}\noutputs: {tag: {}}'
const after = 'runs: {using: node20}\ninputs: {needed: {required: true}, active: {default: new}}'
const flow = (extra = '', target = 'Owner/Act@v1') => `jobs:
  build:
    steps:
      - id: release
        uses: ${target}
${extra}`
const sample = (text) =>
  analyze({ before, after, target: 'owner/act', workflows: [{ file: 'ci.yml', text }] })
const find = (r, name) => r.changes.find((d) => d.name === name)
const withFields =
  '        with:\n          REMOVED: private-value\n          active: false\n          needed: 0'

test('key presence matters even for empty, false and zero values', () => {
  const r = sample(flow(withFields))
  assert.equal(find(r, 'removed').sites[0].line, 7)
  assert.equal(find(r, 'active').status, 'unused')
  assert.equal(find(r, 'needed').status, 'unused')
  assert.equal(find(r, 'tag').status, 'unused')
  assert.doesNotMatch(JSON.stringify(r), /private-value/)
})

test('omission, new requirement and changed default have distinct statuses', () => {
  const r = sample(flow())
  assert.equal(find(r, 'removed').status, 'unused')
  assert.equal(find(r, 'needed').status, 'impact')
  assert.equal(find(r, 'needed').sites[0].line, 5)
  assert.equal(find(r, 'active').status, 'review')
})

test('output access works with dot, bracket, bare if and block syntax', () => {
  for (const x of [
    '      - run: echo "${{ steps.release.outputs.tag }}"',
    "      - run: echo ${{ steps['release'].outputs['tag'] }}",
    "      - run: echo ${{ steps.release['outputs'].TAG }}",
    "      - if: steps.release.outputs.tag != 'none'\n        run: echo test",
    "      - if: 'steps.release.outputs.tag != ''none'''\n        run: echo test",
    "      - if: '${{ steps[''release''].outputs[''tag''] }}'\n        run: echo test",
  ]) {
    const d = find(sample(flow(x)), 'tag')
    assert.equal(d.status, 'impact', x)
    assert.equal(d.sites[0].line, 6)
  }
  const r = sample(
    flow('      - run: |\n          echo ok\n          echo "${{ steps.release.outputs.tag }}"'),
  )
  assert.equal(find(r, 'tag').sites[0].line, 8)
})

test('do not scan comments, example strings or unrelated jobs', () => {
  const r = sample(
    flow(`      - run: echo "steps.release.outputs.tag" # \${{ steps.release.outputs.tag }}
      - run: echo "\${{ 'steps.release.outputs.tag' }}"
  other:
    steps:
      - run: echo "\${{ steps.release.outputs.tag }}"`),
  )
  assert.equal(find(r, 'tag').status, 'unused')
})

test('dynamic references get a review signal instead of an exact match', () => {
  for (const ref of [
    'steps.release.outputs[env.KEY]',
    'toJSON(steps.release.outputs)',
    'steps[env.NAME].outputs.tag',
  ]) {
    const r = sample(flow('      - run: echo "${{ ' + ref + ' }}"'))
    assert.equal(find(r, 'tag').status, 'review')
  }
})

test('inherited secrets are uncertain and never reported as confirmed absent', () => {
  const r = analyze({
    ...library,
    workflows: [{ text: library.workflows[0].text.replace('    with:', '    secrets: inherit\n    with:') }],
  })
  assert.equal(find(r, 'REGISTRY_KEY').status, 'review')
  assert.equal(find(r, 'REGISTRY_KEY').sites[0].why, 'inherit')
})

test('removed explicit secret is located, value never appears in output', () => {
  const text =
    'jobs:\n  deploy:\n    uses: org/actions/.github/workflows/d.yml@v3\n    secrets:\n      KEY: ${{ secrets.PRIVATE_NAME }}'
  const r = analyze({
    before: 'on: {workflow_call: {secrets: {KEY: {required: true}}}}',
    after: 'on: workflow_call',
    workflows: [{ file: 'use.yml', text }],
  })
  assert.equal(r.changes[0].sites[0].line, 5)
  for (const f of ['json', 'markdown', 'text'])
    assert.doesNotMatch(format(bundle([r]), { format: f }), /PRIVATE_NAME/)
})

test('composite actions can call other actions and use step outputs', () => {
  const text = `name: Build
outputs:
  digest:
    value: \${{ steps.release.outputs.tag }}
runs:
  using: composite
  steps:
    - uses: owner/act@v1
      id: release
`
  assert.equal(find(sample(text), 'tag').sites[0].line, 4)
})

test('missing or ambiguous targets fail explicitly', () => {
  assert.throws(() => sample(flow('', 'other/repo@main')), /No matching/)
  assert.throws(
    () => analyze({ before, after, workflows: [{ text: flow('      - uses: other/repo@main') }] }),
    /--uses/,
  )
  assert.throws(() => calls(flow('      - id: release\n        run: true')), /Duplicate/)
  assert.throws(() => calls(flow('        with: [one]')), /mapping/)
})

test('local and Docker actions do not trigger remote metadata fetching', () => {
  const text = flow('      - uses: docker://alpine:3\n      - uses: ./local/action', './')
  assert.equal(calls(text).length, 2)
  assert.equal(upgrades(text, text).pairs.length, 0)
})

test('stable ids disambiguate multiple prior versions and changed step order', () => {
  const original = flow('      - uses: owner/act@v0\n        id: second')
  const revised = flow('      - uses: owner/act@v1\n        id: second', 'owner/act@v2')
  assert.deepEqual(
    upgrades(original, revised).pairs.map((p) => [p.from, p.to]),
    [
      ['v1', 'v2'],
      ['v0', 'v1'],
    ],
  )
  const unknown = upgrades(original, revised.replace('id: second', 'id: unrecognized'))
  assert.equal(unknown.warnings.length, 1)
})

test('group repeated upgrades and only inspect the post-upgrade values', async () => {
  const a = flow(withFields)
  const b = flow('        with:\n          needed: 1', 'owner/act@v2')
  const requests = []
  const data = await runPlan(
    ['ci.yml', 'test.yml'].map((file) => ({ file, before: a, after: b })),
    async (path, ref) => {
      requests.push(path + '@' + ref)
      return ref === 'v1' ? before : after
    },
  )
  assert.equal(data.reports.length, 1)
  assert.equal(data.reports[0].matched, 2)
  assert.equal(data.totals.impact, 0)
  assert.equal(data.totals.review, 1)
  assert.equal(requests.length, 2)
})

test('partial failure preserves successful results and fails even in reporting mode', async () => {
  const patches = [
    { file: 'a.yml', before: flow(), after: flow('', 'owner/act@v2') },
    { file: 'broken.yml', before: 'bad: [', after: '{}' },
  ]
  const data = await runPlan(patches, async (_, ref) => (ref === 'v1' ? before : after))
  assert.equal(data.reports.length, 1)
  assert.equal(data.warnings.length, 1)
  assert.equal(exitStatus(data, 'never'), 2)
})
