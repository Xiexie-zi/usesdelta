import { parseArgs } from 'node:util'
import { readFileSync, readdirSync, statSync, appendFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { LIMIT } from './yaml.mjs'
import { reference, identity, validRef } from './refs.mjs'
import { analyze, bundle, runPlan, exitStatus } from './engine.mjs'
import { download } from './network.mjs'
import { publicPR } from './public-pr.mjs'
import { gitWorkflows } from './git.mjs'
import { demo } from './examples.mjs'
import { clean, format } from './report.mjs'

const version = __USESDELTA_VERSION__
const usage = [
  'UsesDelta ' + version + '   |   Check what an Actions upgrade changes for your workflow.',
  '',
  '  usesdelta demo',
  '  usesdelta diff OLD.yml NEW.yml [--workflow FILE_OR_DIR] [--uses OWNER/REPO]',
  '  usesdelta diff OWNER/REPO@FROM TO [--workflow FILE_OR_DIR]',
  '  usesdelta check BEFORE_WORKFLOW.yml AFTER_WORKFLOW.yml --allow OWNER/REPO',
  '  usesdelta pr --base GIT_REF [--head HEAD] --allow OWNER/REPO',
  '  usesdelta github https://github.com/OWNER/REPO/pull/NUMBER',
  '',
  '  --workflow     A caller file, workflow directory or repository root. Repeatable.',
  '  --uses         Target without @ref. Include a subpath for nested actions or reusable workflows.',
  '  --allow        Fetch public metadata for these repositories, comma-separated. Repeatable.',
  '  --online       Allow public metadata requests for all matched refs (check/pr only).',
  '  --format       text (default), json or markdown. JSON includes all changes.',
  '  --all          Include informational and unmatched changes in text and Markdown.',
  '  --fail-on      impact (default), review or never. Incomplete checks always return 2.',
  '  --lang         en (default) or zh.',
  '',
  'diff with @ref reads public GitHub metadata. Local files and demo require no network.',
  'pr reads modified workflow paths at two local revisions. No checkout or workflow execution.',
  'github reads public PR metadata, changed workflow files and matched dependencies from GitHub.',
  'Exit 0: below threshold. 1: threshold reached. 2: error/incomplete. demo exits 0.',
].join('\n')

function fileText(name) {
  const stat = statSync(name)
  if (!stat.isFile() || stat.size > LIMIT)
    throw new Error('Expected a regular file up to 1 MiB: ' + basename(name))
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(name))
}

function callers(files) {
  const found = []
  for (const file of files) {
    if (statSync(file).isDirectory()) {
      const sub = join(file, '.github', 'workflows')
      const dir = statSync(sub, { throwIfNoEntry: false })?.isDirectory() ? sub : file
      const entries = readdirSync(dir, { withFileTypes: true }).filter(
        (e) => e.isFile() && /\.ya?ml$/.test(e.name),
      )
      if (!entries.length) throw new Error('No workflow YAML files found in ' + basename(file))
      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        found.push({ file: entry.name, text: fileText(join(dir, entry.name)) })
      }
    } else found.push({ file: basename(file), text: fileText(file) })
  }
  return found
}

function resolver({ allow = [], online = false }) {
  const allowed = new Set(
    allow
      .flatMap((v) => v.split(/[\s,]+/))
      .filter(Boolean)
      .map((repo) => {
        const id = identity(repo, false)
        if (id.split('/').length !== 2) throw new Error('--allow accepts owner/repository names only.')
        return id
      }),
  )
  const cache = new Map()
  return (path, ref) => {
    if (!online && !allowed.has(path.split('/').slice(0, 2).join('/'))) {
      throw new Error('Remote metadata disabled. Set --allow owner/repo for a public repository.')
    }
    const key = path + '@' + ref
    if (!cache.has(key)) cache.set(key, download(path, ref))
    return cache.get(key)
  }
}

async function diff(args, flags) {
  const workflows = callers(flags.workflow || [])
  const [first, second] = args
  if (statSync(first, { throwIfNoEntry: false }) || !first.includes('@')) {
    return analyze({
      before: fileText(first),
      after: fileText(second),
      target: flags.uses,
      workflows,
      label: basename(first) + ' → ' + basename(second),
    })
  }
  const { path, ref: from } = reference(first)
  if (!from) throw new Error('Expected a public GitHub reference.')
  if (flags.uses && identity(flags.uses) !== path) throw new Error('--uses does not match the remote target.')
  const other = second.includes('@') ? reference(second) : { path, ref: second }
  if (other.path !== path || !validRef(other.ref))
    throw new Error('Compare two refs of the same public repository path.')
  const [before, after] = await Promise.all([from, other.ref].map((ref) => download(path, ref)))
  return {
    ...analyze({ before, after, target: path, workflows, label: from + ' → ' + other.ref }),
    refs: { from, to: other.ref },
  }
}

export async function run(argv) {
  const {
    positionals: [cmd, ...args],
    values: v,
  } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      format: { type: 'string', default: 'text' },
      lang: { type: 'string', default: 'en' },
      'fail-on': { type: 'string', default: 'impact' },
      all: { type: 'boolean' },
      online: { type: 'boolean' },
      allow: { type: 'string', multiple: true },
      uses: { type: 'string' },
      workflow: { type: 'string', multiple: true },
      base: { type: 'string' },
      head: { type: 'string' },
    },
  })
  if (v.version) return { code: 0, output: version + '\n' }
  if (v.help || !cmd) return { code: 0, output: usage + '\n' }
  if (!['impact', 'review', 'never'].includes(v['fail-on'])) throw new Error('Invalid --fail-on.')
  if (!['en', 'zh'].includes(v.lang)) throw new Error('Invalid --lang.')
  if (!['text', 'json', 'markdown'].includes(v.format)) throw new Error('Invalid --format.')
  if ((v.workflow || v.uses !== undefined) && cmd !== 'diff')
    throw new Error('--workflow and --uses require diff.')
  if ((v.online || v.allow) && !['check', 'pr'].includes(cmd))
    throw new Error('--online and --allow require check or pr.')
  if ((v.base !== undefined || v.head !== undefined) && cmd !== 'pr')
    throw new Error('--base and --head require pr.')
  let data
  if (cmd === 'demo' && !args.length) data = bundle([analyze(demo())])
  else if (cmd === 'diff' && args.length === 2) data = bundle([await diff(args, v)])
  else if (cmd === 'github' && args.length === 1) data = await publicPR(args[0])
  else if (cmd === 'check' && args.length === 2) {
    data = await runPlan(
      [{ file: basename(args[1]), before: fileText(args[0]), after: fileText(args[1]) }],
      resolver(v),
    )
  } else if (cmd === 'pr' && !args.length && v.base) {
    data = await runPlan(gitWorkflows(v.base, v.head || 'HEAD'), resolver(v))
  } else throw new Error('Unexpected arguments. Run usesdelta --help for examples.')
  return {
    code: cmd === 'demo' ? 0 : exitStatus(data, v['fail-on']),
    output: format(data, { format: v.format, all: v.all, lang: Number(v.lang === 'zh') }),
  }
}

export async function runAction() {
  const get = (k) => (process.env['INPUT_' + k] || '').trim()
  const event =
    process.env.GITHUB_EVENT_PATH && JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'))
  const base = get('BASE') || event?.pull_request?.base?.sha
  const head = get('HEAD') || event?.pull_request?.head?.sha
  if (!base || !head) throw new Error('Use a pull_request event or provide base and head explicitly.')
  const threshold = get('FAIL-ON') || 'impact'
  if (!['impact', 'review', 'never'].includes(threshold)) throw new Error('Invalid fail-on input.')
  const allow = get('ALLOW')
  const data = await runPlan(
    gitWorkflows(base, head),
    resolver({ online: allow === '*', allow: allow === '*' ? [] : [allow] }),
  )
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, format(data, { format: 'markdown' }))
  process.stdout.write(format(data).replace(/::/g, '∶∶'))
  if (process.env.GITHUB_OUTPUT) {
    const entries = { ...data.totals, compared: data.reports.length, incomplete: data.warnings.length }
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      Object.entries(entries)
        .map(([k, v]) => k + '=' + v)
        .join('\n') + '\n',
    )
  }
  process.exitCode = exitStatus(data, threshold)
}

if (typeof require !== 'undefined' && require.main === module) {
  run(process.argv.slice(2))
    .then(({ code, output }) => {
      process.stdout.write(output)
      process.exitCode = code
    })
    .catch((err) => {
      process.stderr.write('UsesDelta: ' + clean(err.message) + '\n')
      process.exitCode = 2
    })
}
