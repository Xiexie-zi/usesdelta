import test from 'node:test'
import assert from 'node:assert/strict'
import { join, resolve, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync, execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { demo, demoWorkflow, snapshots } from '../src/examples.mjs'
import { analyze, bundle } from '../src/engine.mjs'
import { contract } from '../src/contracts.mjs'

const cli = resolve('dist/usesdelta.cjs')
const action = resolve('action.cjs')
const read = (path) => readFileSync(path, 'utf8')
const meta = JSON.parse(read('package.json'))
const run = (args, cwd, overrides = {}) =>
  spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 12000,
    ...overrides,
  })
function dir(t) {
  const parent = realpathSync(tmpdir())
  const tmp = mkdtempSync(join(parent, 'usesdelta-test-'))
  t.after(() => {
    if (dirname(realpathSync(tmp)) === parent && tmp.startsWith(join(parent, 'usesdelta-test-'))) {
      rmSync(tmp, { recursive: true, force: true, maxRetries: 3 })
    }
  })
  return tmp
}
function repository(t) {
  const cwd = dir(t)
  const git = (...args) =>
    execFileSync('git', args, {
      cwd,
      windowsHide: true,
      encoding: 'utf8',
      stdio: 'pipe',
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
      },
    }).trim()
  git('init', '--quiet', '-b', 'main')
  const folder = join(cwd, '.github', 'workflows')
  mkdirSync(folder, { recursive: true })
  const commit = (text) => {
    writeFileSync(join(folder, 'ci.yml'), text)
    git('add', '.')
    git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'test')
    return git('rev-parse', 'HEAD')
  }
  const base = commit(demoWorkflow.replace('@v4.0.1', '@v3.1.6'))
  const head = commit(demoWorkflow)
  return { cwd, base, head }
}

test('built CLI and source engine agree on a complete offline demo', () => {
  const r = run(['demo', '--format', 'json'])
  assert.equal(r.status, 0, r.stderr)
  assert.deepEqual(JSON.parse(r.stdout), bundle([analyze(demo())]))
  assert.equal(run(['--version']).stdout.trim(), meta.version)
  assert.match(run(['--help']).stdout, /GitHub/)
})

test('local caller directory and Unicode paths work without a network', (t) => {
  const cwd = dir(t)
  const workflows = join(cwd, '.github', 'workflows')
  mkdirSync(workflows, { recursive: true })
  writeFileSync(join(workflows, '构建.yml'), demoWorkflow)
  writeFileSync(join(cwd, 'a.yml'), snapshots[0])
  writeFileSync(join(cwd, 'b.yml'), snapshots[1])
  const args = ['diff', 'a.yml', 'b.yml', '--workflow', '.', '--format', 'markdown', '--lang', 'zh']
  const r = run(args, cwd)
  assert.equal(r.status, 1, r.stderr)
  assert.match(r.stdout, /直接影响 2/)
  assert.match(r.stdout, /构建.yml:10/)
  assert.equal(run([...args, '--fail-on', 'never'], cwd).status, 0)
  assert.equal(run([...args, '--uses', 'other/repo'], cwd).status, 2)
})

test('invalid flags and malformed files do not look like success', (t) => {
  const cwd = dir(t)
  writeFileSync(join(cwd, 'bad.yml'), 'name: [not-closed-sensitive')
  for (const args of [
    ['diff', 'bad.yml', 'bad.yml'],
    ['demo', '--format', 'html'],
    ['demo', '--fail-on', 'none'],
    ['demo', '--bogus'],
    ['pr', '--base', '--help'],
  ]) {
    const r = run(args, cwd)
    assert.equal(r.status, 2)
    assert.doesNotMatch(r.stderr, /not-closed-sensitive/)
  }
})

test('check and pr are offline unless explicitly enabled', (t) => {
  const { cwd, base, head } = repository(t)
  writeFileSync(join(cwd, 'a.yml'), demoWorkflow.replace('v4.0.1', 'v3.1.6'))
  writeFileSync(join(cwd, 'b.yml'), demoWorkflow)
  for (const args of [
    ['check', 'a.yml', 'b.yml'],
    ['pr', '--base', base, '--head', head],
    ['pr', '--base', 'HEAD~1'],
  ]) {
    const r = run([...args, '--format', 'json'], cwd)
    assert.equal(r.status, 2, r.stderr)
    assert.match(JSON.parse(r.stdout).warnings[0].message, /Remote metadata disabled/)
  }
  assert.equal(run(['pr', '--base', head], cwd).status, 0)
})

test('the GitHub Action writes its outputs and a summary even for an incomplete dependency check', (t) => {
  const { cwd, base, head } = repository(t)
  const event = join(cwd, 'event.json'),
    summary = join(cwd, 'summary.md'),
    output = join(cwd, 'output')
  writeFileSync(event, JSON.stringify({ pull_request: { base: { sha: base }, head: { sha: head } } }))
  const env = {
    ...process.env,
    GITHUB_EVENT_PATH: event,
    GITHUB_STEP_SUMMARY: summary,
    GITHUB_OUTPUT: output,
    INPUT_BASE: '',
    INPUT_HEAD: '',
    INPUT_ALLOW: '',
    'INPUT_FAIL-ON': 'never',
  }
  const result = spawnSync(process.execPath, [action], { cwd, env, encoding: 'utf8', windowsHide: true })
  assert.equal(result.status, 2, result.stderr)
  assert.match(read(summary), /INCOMPLETE/)
  assert.match(read(output), /incomplete=1/)
  const schema = contract(read('action.yml'))
  for (const key of schema.outputs.keys()) assert.ok(read(output).includes(key + '='))
})

test('a standalone browser build contains bundled code and no remote script dependencies', () => {
  const page = read('dist/UsesDelta.html')
  assert.match(page, /UsesDelta/)
  assert.ok(page.includes('v' + meta.version))
  assert.doesNotMatch(page, /<!--(?:JS|CSS)-->|<script[^>]+src=/)
})
