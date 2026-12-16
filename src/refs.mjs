export function validRef(ref) {
  return (
    typeof ref === 'string' &&
    ref.length <= 200 &&
    /^[A-Za-z0-9_][A-Za-z0-9._/+-]*$/.test(ref) &&
    ref.split('/').every((p) => p !== '' && !p.startsWith('.') && !p.endsWith('.') && !p.endsWith('.lock')) &&
    !ref.includes('..')
  )
}

export function identity(path, local = true) {
  if (typeof path !== 'string' || path.length > 500) throw new Error('Invalid action or workflow path.')
  const relative = path.startsWith('./')
  const parts = (relative ? path.slice(2) : path).split('/')
  if (
    (relative && !local) ||
    (!relative && (parts.length < 2 || !/^[A-Za-z0-9-]+$/.test(parts[0]))) ||
    parts.some((p) => !/^[a-zA-Z0-9_.-]+$/.test(p) || p === '.' || p === '..')
  ) {
    throw new Error('Use owner/repository[/path] for a public action or workflow.')
  }
  if (!relative) {
    parts[0] = parts[0].toLowerCase()
    parts[1] = parts[1].toLowerCase()
  }
  return (relative ? './' : '') + parts.join('/')
}

export function reference(value) {
  if (typeof value !== 'string') throw new Error('Expected a literal uses reference.')
  if (value.startsWith('./')) return { path: identity(value), ref: null }
  const [path, ref, ...rest] = value.split('@')
  if (rest.length || !validRef(ref)) throw new Error('Expected owner/repository[/path]@ref.')
  return { path: identity(path, false), ref }
}

export function publicUrls(path, ref) {
  const [owner, repo, ...parts] = identity(path, false).split('/')
  if (!validRef(ref)) throw new Error('Unsupported GitHub ref. Use a tag, branch or commit SHA.')
  const base =
    'https://raw.githubusercontent.com/' +
    owner +
    '/' +
    repo +
    '/' +
    ref.split('/').map(encodeURIComponent).join('/') +
    '/'
  if (parts[0] === '.github' && parts[1] === 'workflows' && parts.length === 3 && /\.ya?ml$/.test(parts[2])) {
    return [base + parts.join('/')]
  }
  return ['action.yml', 'action.yaml'].map((name) => base + [...parts, name].join('/'))
}
