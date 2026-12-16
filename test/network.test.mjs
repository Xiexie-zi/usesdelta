import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePR, publicPR } from '../src/public-pr.mjs'
import { download, readPublic } from '../src/network.mjs'
import { identity, reference, publicUrls } from '../src/refs.mjs'
import { LIMIT } from '../src/yaml.mjs'
import { exitStatus } from '../src/engine.mjs'

const p = 'https://github.com/Owner/Some-repo/pull/7'
const sha = (c) => c.repeat(40)
const work = '.github/workflows/ci.yml'
const response = (data) => new Response(typeof data === 'string' ? data : JSON.stringify(data))
const record = { filename: work, status: 'modified' }

function fixture({ files = [record], count = files.length, miss = false, change = true } = {}) {
  const reads = []
  async function request(url, init) {
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    reads.push(url)
    if (url.endsWith('/pulls/7'))
      return response({ base: { sha: sha('a') }, head: { sha: sha('c') }, changed_files: count })
    if (url.includes('/compare/')) return response({ merge_base_commit: { sha: sha('b') }, files })
    if (url.endsWith('/' + work)) {
      const tag = url.includes(sha('b')) || !change ? 'v1' : 'v2'
      return response(
        'jobs:\n  job:\n    steps:\n      - uses: org/repo@' +
          tag +
          '\n        with:\n          mode: only-local-value',
      )
    }
    if (miss) return new Response(null, { status: 404 })
    if (url.endsWith('v1/action.yml')) return response('runs: {using: node20}\ninputs: {mode: {}}')
    if (url.endsWith('v2/action.yml')) return response('runs: {using: node24}')
    throw new Error('Unhandled URL')
  }
  return { request, reads }
}

test('path identity preserves nested path case and normalizes repo case', () => {
  assert.equal(identity('Owner/Repo/DoIt'), 'owner/repo/DoIt')
  assert.deepEqual(reference('./.github/workflows/x.yaml'), { path: './.github/workflows/x.yaml', ref: null })
  assert.equal(publicUrls('a/b/Lint', 'v1')[1], 'https://raw.githubusercontent.com/a/b/v1/Lint/action.yaml')
  assert.deepEqual(publicUrls('a/b/.github/workflows/hello.yml', 'main'), [
    'https://raw.githubusercontent.com/a/b/main/.github/workflows/hello.yml',
  ])
})

test('invalid refs, hosts and paths cannot become network requests', async () => {
  for (const path of [
    '.',
    './foo',
    'owner/repo/../x',
    'https://example.org/r/s',
    'owner//repo',
    '../foo',
    'a/b@x',
  ]) {
    assert.throws(() => publicUrls(path, 'v1'), undefined, path)
  }
  for (const ref of ['main?url=other', 'main#x', '../branch', 'x//a', '@x', 'x/y.lock', '']) {
    assert.throws(() => publicUrls('a/b', ref))
  }
  await assert.rejects(
    readPublic('https://example.org', 'v1', () => assert.fail('unexpected request')),
    /Unsupported host/,
  )
})

test('PR link parser accepts GitHub file view, rejects other domains and query strings', () => {
  assert.deepEqual(parsePR(p + '/files#diff-123'), { repo: 'owner/some-repo', number: 7 })
  for (const url of [
    p + '?token=never',
    p.replace('github.com', 'github.com.invalid'),
    p.replace('pull/7', 'issues/7'),
    p + '/../8',
  ]) {
    assert.throws(() => parsePR(url))
  }
})

test('falls back to action.yaml only on a 404', async () => {
  const urls = []
  assert.equal(
    await download('a/b', 'v1', async (url) => {
      urls.push(url)
      return urls.length === 1 ? new Response(null, { status: 404 }) : response('ok')
    }),
    'ok',
  )
  assert.equal(urls.length, 2)
  assert.ok(urls[1].endsWith('action.yaml'))
  await assert.rejects(
    download('a/b', 'v1', async () => new Response(null, { status: 429 })),
    /429/,
  )
})

test('limits and errors stop downloads without forwarding upstream bodies', async () => {
  await assert.rejects(
    download('a/b', 'v1', async () => response('x'.repeat(LIMIT + 1))),
    /oversized/,
  )
  await assert.rejects(
    download(
      'a/b',
      'v1',
      async () => new Response('small', { headers: { 'content-length': String(LIMIT + 1) } }),
    ),
    /exceeds/,
  )
  await assert.rejects(
    download('a/b', 'v1', async () => new Response(new Uint8Array([255]))),
    /invalid UTF-8/,
  )
  await assert.rejects(
    download('a/b', 'v1', async () => {
      throw new Error('private URL')
    }),
    /Cannot read GitHub/,
  )
  await assert.rejects(
    download('a/b', 'v1', async () => new Response(null, { status: 404 })),
    /No public metadata/,
  )
})

test('public PR compares against merge base, returns lines and never echoes supplied values', async () => {
  const { request, reads } = fixture({
    files: [
      record,
      { filename: 'outside.yml', status: 'modified' },
      { filename: '.github/workflows/new.yml', status: 'added' },
    ],
  })
  const result = await publicPR(p, request)
  assert.equal(result.pullRequest.base, sha('b'))
  assert.equal(result.pullRequest.modifiedWorkflows, 1)
  assert.equal(result.reports[0].changes[0].sites[0].line, 6)
  assert.deepEqual(result.totals, { impact: 1, review: 1, unused: 0, info: 0 })
  assert.equal(reads.length, 6)
  assert.ok(reads[2].includes(sha('b')))
  assert.doesNotMatch(JSON.stringify(result) + reads.join(), /only-local-value/)
})

test('truncated PR comparison is incomplete, not green', async () => {
  await assert.rejects(publicPR(p, fixture({ count: 3 }).request), /Incomplete/)
  await assert.rejects(publicPR(p, fixture({ count: 301 }).request), /300 changed/)
  await assert.rejects(
    publicPR(p, async () => new Response(null, { status: 404 })),
    /unavailable/,
  )
})

test('missing public metadata results in incomplete status even if threshold disabled', async () => {
  const result = await publicPR(p, fixture({ miss: true }).request)
  assert.equal(result.warnings.length, 1)
  assert.equal(exitStatus(result, 'never'), 2)
})

test('identical refs do not initiate dependency lookups', async () => {
  const { request, reads } = fixture({ change: false })
  const result = await publicPR(p, request)
  assert.equal(reads.length, 4)
  assert.equal(result.reports.length, 0)
  assert.equal(exitStatus(result), 0)
})

test('a 403 with zero remaining requests reports the reset time without auto-retrying', async () => {
  const reset = Math.ceil(Date.now() / 1000) + 90
  let tries = 0
  const request = async () => {
    tries++
    return new Response('body-should-not-be-printed', {
      status: 403,
      headers: {
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(reset),
      },
    })
  }
  await assert.rejects(
    publicPR(p, request),
    (e) =>
      e.message.includes(new Date(reset * 1000).toISOString()) &&
      e.message.includes('offline') &&
      !e.message.includes('body-should-not-be-printed'),
  )
  assert.equal(tries, 1)
})

test('ordinary forbidden responses are distinct from a rate limit', async () => {
  await assert.rejects(
    publicPR(p, async () => new Response(null, { status: 403 })),
    /HTTP 403/,
  )
})

test('429 reports Retry-After when present and does not invent a deadline', async () => {
  for (const [headers, message] of [
    [{ 'Retry-After': '10' }, /Retry after/],
    [{}, /Try again later/],
    [{ 'Retry-After': 'invalid' }, /Try again later/],
  ]) {
    await assert.rejects(
      publicPR(p, async () => new Response(null, { status: 429, headers })),
      message,
    )
  }
})
