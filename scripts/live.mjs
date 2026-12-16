import { deepStrictEqual as equal } from 'node:assert'
import { analyze } from '../src/engine.mjs'
import { contract } from '../src/contracts.mjs'
import { demo, snapshots, target, refs } from '../src/examples.mjs'
import { download, readPublic } from '../src/network.mjs'
import { upgrades } from '../src/callers.mjs'

const [before, after] = await Promise.all(refs.map((r) => download(target, r.sha)))
for (const [i, text] of [before, after].entries()) {
  const a = contract(text)
  const b = contract(snapshots[i])
  for (const group of ['inputs', 'outputs']) equal([...a[group].keys()].sort(), [...b[group].keys()].sort())
  equal(a.runtime, b.runtime)
}
const signature = (r) => r.changes.map((d) => [d.status, d.rule, d.name, d.from, d.to, d.sites]).sort()
const actual = analyze({ ...demo(), before, after })
equal(signature(actual), signature(analyze(demo())))
console.log('Pinned public interface replay matches the offline example.', actual.counts)

// Replay a published downstream workflow change, without checking out or executing its content.
const ddnet = ['4760ff71c7d79e0ab7d89d71b459d3af31488959', '0e0ebe9aeaf88104f5f9988c352bcc1552157f83']
const [original, revised] = await Promise.all(
  ddnet.map((sha) =>
    readPublic('https://raw.githubusercontent.com/ddnet/ddnet/' + sha + '/.github/workflows/build.yml', sha),
  ),
)
const selected = upgrades(original, revised, 'build.yml')
  .pairs.filter((p) => p.from === 'v3' && p.to === 'v4' && p.caller.path === target)
  .map((p) => p.caller)
equal(selected.length, 3)
const dd = analyze({ before, after, selected, target })
const affected = dd.changes
  .filter((c) => c.status === 'impact')
  .map((c) => [c.name, c.sites.map((s) => s.line)])
equal(affected, [
  ['gcov', [158, 175, 211]],
  ['gcov_include', [159, 176, 212]],
])
console.log('DDNet #7995 with pinned Codecov versions:', affected)

const labeler = 'actions/labeler'
const [v4, v5] = await Promise.all(
  ['ac9175f8a1f3625fd0d4fb234536d26811351594', '8558fd74291d67161a8a78ce36a881fa63b766a9'].map((sha) =>
    download(labeler, sha),
  ),
)
for (const explicit of [false, true]) {
  const text =
    'jobs:\n  label:\n    steps:\n      - uses: actions/labeler@v5\n' +
    (explicit ? '        with:\n          dot: false\n' : '')
  const report = analyze({ before: v4, after: v5, target: labeler, workflows: [{ file: 'ci.yml', text }] })
  equal(
    report.changes.find((c) => c.name === 'dot' && c.rule === 'input.default')?.status,
    explicit ? 'unused' : 'review',
  )
}
console.log('Labeler default change only flags callers that omit the dot input.')
