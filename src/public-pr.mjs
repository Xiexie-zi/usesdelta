import { readPublic, download } from './network.mjs'
import { runPlan, parallelMap } from './engine.mjs'
import { identity } from './refs.mjs'
import { LIMIT } from './yaml.mjs'

export function parsePR(url) {
  const matched =
    /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9_.-]+)\/pull\/([1-9][0-9]{0,9})(?:\/(?:files|commits)?)?(?:#[A-Za-z0-9_-]+)?$/.exec(
      url.trim(),
    )
  if (!matched) throw new Error('Use a public link like https://github.com/owner/repo/pull/123.')
  return { repo: identity(matched[1], false), number: Number(matched[2]) }
}

function sha(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{40}$/.test(value))
    throw new Error('Invalid revision in GitHub response.')
  return value
}

export async function publicPR(url, request = globalThis.fetch) {
  const { repo, number } = parsePR(url)
  const endpoint = 'https://api.github.com/repos/' + repo
  const label = repo + '#' + number
  async function json(path) {
    const body = await readPublic(endpoint + path, label, request, 6 * LIMIT)
    if (!body) throw new Error('Public pull request or comparison unavailable for ' + label + '.')
    try {
      return JSON.parse(body)
    } catch {
      throw new Error('Invalid GitHub response for ' + label + '.')
    }
  }
  const pr = await json('/pulls/' + number)
  const base = sha(pr.base?.sha)
  const head = sha(pr.head?.sha)
  if (pr.changed_files > 300) throw new Error('Over 300 changed files. Compare locally with the pr command.')
  const comparison = await json('/compare/' + base + '...' + head + '?per_page=1')
  const start = sha(comparison.merge_base_commit?.sha)
  if (!Array.isArray(comparison.files) || comparison.files.length !== pr.changed_files) {
    throw new Error('Incomplete comparison. Retry or compare local Git revisions.')
  }
  const files = comparison.files.filter(
    (f) => f.status === 'modified' && /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f.filename),
  )
  if (files.length > 25) throw new Error('Over 25 modified workflows. Use the local pr command.')
  function read(file, version) {
    const location =
      'https://raw.githubusercontent.com/' +
      repo +
      '/' +
      version +
      '/' +
      file.split('/').map(encodeURIComponent).join('/')
    return readPublic(location, file, request)
  }
  const patches = await parallelMap(files, async ({ filename: file }) => {
    const [before, after] = await Promise.all([read(file, start), read(file, head)])
    if (!before || !after) throw new Error('Missing workflow revision in ' + label + '.')
    return { file, before, after }
  })
  const cache = new Map()
  const data = await runPlan(patches, (path, ref) => {
    const key = path + '@' + ref
    if (!cache.has(key)) cache.set(key, download(path, ref, request))
    return cache.get(key)
  })
  data.pullRequest = { repo, number, base: start, head, modifiedWorkflows: files.length }
  return data
}
