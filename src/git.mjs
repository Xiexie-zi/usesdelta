import { execFileSync } from 'node:child_process'
import { LIMIT } from './yaml.mjs'
import { validRef } from './refs.mjs'

export function gitWorkflows(base, head, cwd = process.cwd()) {
  function git(args, size = LIMIT) {
    try {
      return execFileSync('git', ['--no-pager', ...args], {
        cwd,
        windowsHide: true,
        encoding: 'utf8',
        timeout: 15000,
        maxBuffer: size,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' },
      })
    } catch {
      throw new Error(
        'Git could not read both revisions or a file is too large. Check the refs and use fetch-depth: 0.',
      )
    }
  }
  const resolve = (ref) => {
    if (!validRef(ref) && !/^HEAD(?:~[0-9]{1,6}|\^[12]?)$/.test(ref))
      throw new Error('Invalid revision. Supply a tag, branch or SHA.')
    const hash = git(['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']).trim()
    if (!/^[a-f0-9]{40,64}$/.test(hash)) throw new Error('Cannot resolve Git revision.')
    return hash
  }
  const baseSha = resolve(base)
  const b = resolve(head)
  const a = git(['merge-base', baseSha, b]).trim()
  const names = git([
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--name-only',
    '-z',
    '--diff-filter=M',
    a,
    b,
    '--',
    '.github/workflows/',
  ])
    .split('\0')
    .filter((file) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file))
  if (names.length > 80) throw new Error('Too many workflow files. Compare fewer than 81 files per run.')
  return names.map((file) => ({
    file,
    before: git(['cat-file', 'blob', a + ':' + file]),
    after: git(['cat-file', 'blob', b + ':' + file]),
  }))
}
