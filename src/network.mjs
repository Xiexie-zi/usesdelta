import { publicUrls } from './refs.mjs'
import { LIMIT } from './yaml.mjs'

// GitHub also uses 403 for ordinary permission errors. Do not guess a reset time.
function limitMessage(res) {
  const remaining = res.headers.get('x-ratelimit-remaining')
  const after = res.headers.get('retry-after')
  const reset = res.headers.get('x-ratelimit-reset')
  if (res.status !== 429 && !(res.status === 403 && (remaining === '0' || after))) return null
  const now = Date.now()
  const retryTime = after && /^\d+$/.test(after) ? now + Number(after) * 1000 : Date.parse(after ?? '')
  const resetTime = remaining === '0' && reset ? Number(reset) * 1000 : 0
  const time = Math.max(retryTime || 0, resetTime || 0)
  const suggestion =
    Number.isFinite(time) && time > now && time - now <= 86400000
      ? ' Retry after ' + new Date(time).toISOString() + '.'
      : ' Try again later.'
  return (
    'GitHub rate limit reached. HTTP ' +
    res.status +
    '.' +
    suggestion +
    ' Local YAML comparisons still work offline.'
  )
}

// The URLs are constructed here or in public-pr.mjs, never read verbatim from user input.
export async function readPublic(url, ref, request = globalThis.fetch, limit = LIMIT) {
  if (!/^https:\/\/(?:raw\.githubusercontent\.com|api\.github\.com)\//.test(url))
    throw new Error('Unsupported host.')
  let res
  try {
    res = await request(url, {
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(12000),
    })
  } catch {
    throw new Error('Cannot read GitHub at ' + ref + '. Check the connection or use local files.')
  }
  if (res.status === 404) {
    await res.body?.cancel()
    return null
  }
  if (!res.ok) {
    await res.body?.cancel()
    throw new Error(limitMessage(res) || 'GitHub returned HTTP ' + res.status + ' at ' + ref + '.')
  }
  if (Number(res.headers.get('content-length')) > limit) {
    await res.body?.cancel()
    throw new Error('Response exceeds ' + limit / LIMIT + ' MiB.')
  }
  const reader = res.body?.getReader()
  if (!reader) throw new Error('Empty metadata response.')
  let count = 0
  let text = ''
  const decoder = new TextDecoder('utf-8', { fatal: true })
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      count += value.length
      if (count > limit) throw new Error('Response too large.')
      text += decoder.decode(value, { stream: true })
    }
    return text + decoder.decode()
  } catch {
    await reader.cancel().catch(() => {})
    throw new Error('Incomplete, oversized or invalid UTF-8 metadata at ' + ref + '.')
  }
}

export async function download(path, ref, request = globalThis.fetch) {
  for (const url of publicUrls(path, ref)) {
    const text = await readPublic(url, ref, request)
    if (text !== null) return text
  }
  throw new Error('No public metadata found for ' + path + '@' + ref + '.')
}
