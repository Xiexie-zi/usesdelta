import { analyze, bundle } from '../src/engine.mjs'
import { demo, library, refs, target } from '../src/examples.mjs'
import { title, hint, statusText, format, sourceURL, comparisonURL } from '../src/report.mjs'
import { identity, validRef } from '../src/refs.mjs'
import { download } from '../src/network.mjs'
import { publicPR } from '../src/public-pr.mjs'
import { LIMIT } from '../src/yaml.mjs'

const i18n = {
  custom: ['Custom', '自定义'],
  prTab: ['Public PR', '公开 PR'],
  prLabel: ['GitHub pull request URL', 'GitHub 公开 PR 链接'],
  prTry: ['Use DDNet #7995', '填入 DDNet #7995'],
  caseTitle: ['Historical example', '试试真实历史案例'],
  caseBody: [
    'DDNet updated several actions together. Look for the coverage inputs that disappeared in Codecov v4. Tags resolve to their current contents.',
    'DDNet 在同一条 PR 中升级了多个 Action。看看 Codecov v4 移除了哪些仍在使用的参数。版本标签按当前指向读取。',
  ],
  prPrivacy: [
    'Fetches public PR metadata, changed workflow files and action declarations from GitHub. No token is used.',
    '仅从 GitHub 读取公开 PR、变更的工作流与上游声明，无需令牌。',
  ],
  prCompare: ['Review public PR', '检查公开 PR'],
  prNeed: [
    'Enter a public PR URL to check ref changes in modified workflows.',
    '粘贴公开 PR 链接，检查其中变更的工作流依赖版本。',
  ],
  prCount: ['upgrades compared', '组升级已比较'],
  partial: ['Incomplete check', '部分检查未完成'],
  noPair: [
    'No upgrades compared. Only modified workflows with matching job and dependency paths are covered.',
    '未比较到升级。仅检查已修改的工作流内任务与依赖路径匹配的版本变化。',
  ],
  hero: ['Review an Actions upgrade', '检查 GitHub Actions 升级影响'],
  sub: [
    'See which lines in your workflow use changed inputs and outputs.',
    '对照新旧接口，定位工作流里需要修改或复核的行。',
  ],
  help: ['How it works', '使用说明'],
  sample: ['Try an example', '试用示例'],
  reusable: ['Reusable workflow', '可复用工作流'],
  blank: ['Start blank', '清空示例'],
  github: ['GitHub refs', '公开版本'],
  local: ['Local YAML', '本地 YAML'],
  path: ['Action or workflow path', 'Action 或工作流路径'],
  localPath: ['Caller target · optional if unambiguous', '调用目标 · 只有一个时可省略'],
  from: ['From', '原版本'],
  to: ['To', '目标版本'],
  prior: ['Old file', '旧文件'],
  next: ['New file', '新文件'],
  load: ['Open file', '打开文件'],
  caller: ['Caller workflow', '调用方工作流'],
  optional: ['optional', '可选'],
  clear: ['Clear', '清空'],
  paste: ['Paste or drop your workflow YAML here', '粘贴工作流内容，或将 YAML 文件拖到这里'],
  compare: ['Compare versions', '比较版本'],
  results: ['Upgrade report', '升级报告'],
  copy: ['Copy MD', '复制报告'],
  scope: [
    'Checks declarations only. No jobs were run. A changed declaration does not guarantee a failed build.',
    '仅核对接口声明，未运行任务。声明变化不代表构建一定失败。',
  ],
  foot: ['No account, telemetry or workflow uploads.', '无需登录，不收集使用数据，不上传工作流。'],
  private: ['Local only. Files stay in this tab.', '本地处理，文件内容只在当前页面使用。'],
  preset: [
    'Offline example. Change a ref to fetch public GitHub metadata.',
    '示例使用离线快照。修改仓库或版本后，点击比较将请求 GitHub 公开元数据。',
  ],
  public: [
    'Only the public path and refs go to GitHub. Your YAML stays here.',
    '仅向 GitHub 请求上方公开路径和版本。调用方 YAML 留在本机。',
  ],
  need: [
    'Choose two versions, then compare. Use a caller to focus on your workflow.',
    '填写两个版本后点击比较。加入调用方文件即可定位受影响的行。',
  ],
  stale: ['Inputs changed. Compare again to update the report.', '输入已更改，请重新比较以更新结果。'],
  waiting: ['Reading public metadata…', '正在读取公开元数据…'],
  snapshot: ['Offline snapshot', '离线快照'],
  live: ['Public metadata', '公开元数据'],
  files: ['Local files', '本地文件'],
  example: ['Example', '模拟示例'],
  callerCount: ['matched calls', '处匹配调用'],
  provider: ['Interface only', '仅检查接口'],
  focus: ['Needs attention', '优先查看'],
  full: ['All changes', '全部变化'],
  showAll: ['Show all', '展开全部'],
  back: ['Show priority', '只看重点'],
  clearFocus: [
    'No direct matches or review items. Check all changes for additions and unused fields.',
    '未发现直接影响或需复核项。展开全部可查看新增和未直接用到的字段。',
  ],
  none: ['No changes in the checked declarations.', '本次检查的声明项未发生变化。'],
  noCategory: ['No changes in this category.', '该分类下没有变化。'],
  copied: ['Markdown copied.', '已复制 Markdown 报告。'],
  fallback: [
    'Clipboard unavailable. Downloaded the Markdown report.',
    '剪贴板不可用，已改为下载 Markdown 文件。',
  ],
  size: ['Use a UTF-8 YAML file smaller than 1 MiB.', '请使用不超过 1 MiB 的 UTF-8 YAML 文件。'],
  invalid: ['Check the repository path and both refs.', '请检查仓库路径和两个版本号。'],
  close: ['Close', '关闭'],
  helpH1: ['Compare two interfaces', '比较两份接口'],
  help1: [
    'Enter owner/repo or owner/repo/path and two versions. Reusable workflows use owner/repo/.github/workflows/name.yml. For private repositories use Local YAML and paste two action.yml or workflow_call files.',
    '公开仓库可填 owner/repo 或 owner/repo/子目录，可复用工作流可填 owner/repo/.github/workflows/name.yml。私有项目请选择本地 YAML，粘贴两份 action.yml 或含 workflow_call 的工作流。',
  ],
  helpH2: ['Find affected calls', '定位调用'],
  help2: [
    'Paste the proposed caller, then compare. All matching paths are checked regardless of ref. Click a file and line to select it. With no caller the report covers potential interface breaks for all consumers.',
    '粘贴升级后的调用方工作流，再点击比较。按路径匹配所有调用，不限版本。点击行号可选中原文。不提供调用方时，报告展示面向所有用户的潜在不兼容变更。',
  ],
  helpH3: ['Boundaries', '检查范围'],
  help3: [
    'No actions run here. We compare declared inputs, outputs, secret names and runtime. Dynamic access and inherited secrets may need manual review. YAML aliases are unsupported. Default values and caller values are never copied to reports.',
    '工具不执行工作流，仅比较声明的输入、输出、密钥名称和运行时。动态引用和继承的密钥可能需要人工确认。目前不支持 YAML 别名。导出报告不含参数值或密钥值。',
  ],
  helpH4: ['Example sources', '示例来源'],
  help4: [
    'The Codecov example uses interface names from v3.1.6 and v4.0.1 with an illustrative caller. The reusable workflow example is fictional. For reproducible live results use full commit SHAs.',
    'Codecov 示例使用 v3.1.6 及 v4.0.1 接口名称和自编调用例子。可复用工作流示例为虚构数据。如需复现在线结果，建议使用完整提交 SHA。',
  ],
}

const by = (id) => document.getElementById(id)
let lang = Number(navigator.language.toLowerCase().startsWith('zh'))
const t = (key) => i18n[key][lang]
let mode = 'public'
let loaded = null
let sourceKind = ''
let file = 'coverage.yml'
let exampleCaller = false
let filter = 'focus'
let dirty = false
let busy = false
let revision = 0
let uploading
let errorText = ''
const make = (tag, cls, text) => {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  if (text !== undefined) el.textContent = text
  return el
}
const preset = () =>
  mode === 'public' &&
  by('target').value.trim() === target &&
  by('from').value.trim() === refs[0].tag &&
  by('to').value.trim() === refs[1].tag
function banner() {
  by('privacy').textContent = t(
    mode === 'pr' ? 'prPrivacy' : mode === 'local' ? 'private' : preset() ? 'preset' : 'public',
  )
  by('compare').querySelector('span').textContent = t(mode === 'pr' ? 'prCompare' : 'compare')
  by('target-title').textContent = t(mode === 'local' ? 'localPath' : 'path')
}
function render() {
  by('copy').disabled = by('save').disabled = !loaded
  by('compare').disabled = busy
  by('report').hidden = !loaded
  by('placeholder').hidden = !!loaded
  by('error').hidden = !errorText
  by('error').textContent = errorText ? userError(errorText) : ''
  by('feedback').textContent = ''
  by('source').textContent = ''
  by('incomplete').hidden = true
  banner()
  if (!loaded) {
    by('placeholder').textContent = t(busy ? 'waiting' : mode === 'pr' ? 'prNeed' : dirty ? 'stale' : 'need')
    return
  }
  const pr = loaded.pullRequest
  const first = loaded.reports[0]
  if (pr) {
    by('source').textContent = pr.repo + '#' + pr.number + ' · ' + loaded.reports.length + ' ' + t('prCount')
  } else {
    const caption =
      first.matched === 1 && !lang
        ? '1 matched call'
        : first.matched
          ? first.matched + ' ' + t('callerCount')
          : t('provider')
    by('source').textContent = [t(sourceKind), first.target, first.label, caption].filter(Boolean).join(' · ')
  }
  if (loaded.warnings.length) {
    by('incomplete').hidden = false
    by('incomplete').replaceChildren(
      make('strong', '', t('partial')),
      ...loaded.warnings.map((w) => make('div', '', w.file + ' · ' + w.message)),
    )
  }
  const counts = by('counts')
  counts.replaceChildren()
  for (const [k, n] of Object.entries(loaded.totals)) {
    const name =
      k === 'impact' && first?.mode === 'provider' ? ['Potential', '潜在影响'][lang] : statusText[k][lang]
    const button = make('button', k)
    button.type = 'button'
    button.setAttribute('aria-pressed', String(k === filter))
    button.append(make('strong', '', n), make('span', '', name))
    button.onclick = () => {
      filter = filter === k ? 'focus' : k
      render()
    }
    counts.append(button)
  }
  by('filters').textContent =
    filter === 'focus' ? t('focus') : filter === 'all' ? t('full') : statusText[filter][lang]
  by('view').textContent = filter === 'focus' ? t('showAll') : t('back')
  const allRows = loaded.reports.flatMap((r) => r.changes.map((d) => ({ r, d })))
  const priority = Object.keys(statusText)
  const rows = allRows
    .filter(
      ({ d }) =>
        filter === 'all' ||
        d.status === filter ||
        (filter === 'focus' && ['impact', 'review'].includes(d.status)),
    )
    .sort((a, b) => priority.indexOf(a.d.status) - priority.indexOf(b.d.status))
  const results = by('findings')
  results.replaceChildren()
  for (const { d, r } of rows) {
    const row = make('article', 'finding ' + d.status)
    if (pr) {
      const titleLink = make('a', 'pr-target', r.target + ' · ' + r.label + ' ↗')
      titleLink.href = comparisonURL(r)
      titleLink.rel = 'noopener noreferrer'
      titleLink.target = '_blank'
      row.append(titleLink)
    }
    const header = make('div', 'line')
    const badge =
      !r.matched && d.status === 'impact' ? ['Potential', '潜在影响'][lang] : statusText[d.status][lang]
    header.append(
      make('span', 'chip', badge),
      make('code', '', d.group + '.' + d.name),
      make('b', '', title(d, lang)),
    )
    row.append(header, make('p', '', hint(d, r.kind, lang)))
    for (const s of d.sites) {
      const button = make(pr ? 'a' : 'button', 'site', s.file.split('/').pop() + ':' + s.line + ' ↗')
      if (pr) {
        button.href = sourceURL(pr, s)
        button.rel = 'noopener noreferrer'
        button.target = '_blank'
      } else {
        button.type = 'button'
        button.onclick = () => jump('caller', s.line)
      }
      row.append(button)
    }
    if (mode === 'local') {
      for (const [id, n, label] of [
        ['before', d.beforeLine, 'prior'],
        ['after', d.afterLine, 'next'],
      ]) {
        if (!n) continue
        const btn = make('button', 'site', t(label) + ':' + n + ' ↗')
        btn.onclick = () => jump(id, n)
        row.append(btn)
      }
    }
    results.append(row)
  }
  if (!rows.length && !loaded.warnings.length)
    results.append(
      make(
        'div',
        'empty',
        t(!first ? 'noPair' : !allRows.length ? 'none' : filter === 'focus' ? 'clearFocus' : 'noCategory'),
      ),
    )
}

function userError(message) {
  if (lang && message.startsWith('GitHub rate limit reached.')) {
    const iso = /Retry after ([0-9T:.Z-]+Z)/.exec(message)?.[1]
    const when = iso
      ? '请在本地时间 ' + new Date(iso).toLocaleString('zh-CN', { hour12: false }) + ' 后重试。'
      : '请稍后重试。'
    return 'GitHub 暂时限制了请求。' + when + '离线示例和本地 YAML 对比仍可用。'
  }
  const friendly = [
    [
      /^Specify one --uses/,
      '请填写要检查的仓库路径，以区分工作流中的多个调用。',
      'Enter the target path to choose which dependency to check.',
    ],
    [
      /^No matching caller/,
      '找不到相应调用。核对路径或清空调用方，仅比较接口。',
      'No matching call. Check the target path or clear the caller to compare interfaces only.',
    ],
    [/^Use a public link/, '请填写公开 PR 链接，例如 https://github.com/owner/repo/pull/123。'],
    [/^Expected a non-empty/, '请提供两份非空的 YAML 文件。'],
    [/^Cannot compare/, '两份声明的种类必须相同。'],
    [/^Expected action metadata/, '请确认文件含有 runs.using 或 on.workflow_call。'],
    [/^Use owner/, '请填写 owner/repo 或 owner/repo/子目录。'],
    [/^Cannot read GitHub/, '无法连接 GitHub，检查网络或使用本地文件。'],
    [/^No public metadata/, '找不到公开的元数据文件，请检查上游地址与版本。'],
    [/^Public pull request/, '无法读取该公开 PR 或比较结果。'],
  ]
  for (const [re, zh, en] of friendly) if (re.test(message)) return lang ? zh : en || message
  return lang ? '检查未完成。' + message : message
}

function localize() {
  document.documentElement.lang = lang ? 'zh-CN' : 'en'
  for (const e of document.querySelectorAll('[data-i]')) e.textContent = t(e.dataset.i)
  by('caller').placeholder = t('paste')
  by('language').textContent = lang ? 'EN' : '中文'
  render()
}

function jump(id, n) {
  const input = by(id)
  const lines = input.value.split('\n')
  const start = lines.slice(0, n - 1).reduce((x, y) => x + y.length + 1, 0)
  input.focus({ preventScroll: true })
  input.setSelectionRange(start, start + lines[n - 1].length)
  input.scrollTop = Math.max(
    0,
    (n - 1) * parseFloat(getComputedStyle(input).lineHeight) - input.clientHeight / 2,
  )
  input.scrollLeft = 0
  input.scrollIntoView({ block: 'nearest' })
}
function numbers() {
  const count = Math.min(by('caller').value.split('\n').length, 65000)
  by('gutter').textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n')
  by('gutter').scrollTop = by('caller').scrollTop
}
function invalidate() {
  by('sample').value = 'custom'
  revision++
  busy = false
  dirty = true
  loaded = null
  errorText = ''
  render()
}
function switchMode(value) {
  mode = value
  by('pr').hidden = mode !== 'pr'
  by('manual').hidden = mode === 'pr'
  by('local').hidden = mode !== 'local'
  by('public').hidden = mode !== 'public'
  for (const b of document.querySelectorAll('[data-mode]'))
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode))
  invalidate()
}
async function compare() {
  const id = ++revision
  const path = by('target').value.trim()
  const text = by('caller').value
  const workflows = text.trim() ? [{ file, text }] : []
  loaded = null
  errorText = ''
  filter = 'focus'
  try {
    let opts
    if (mode === 'pr') {
      busy = true
      render()
      const result = await publicPR(by('pr-url').value)
      if (id !== revision) return
      loaded = result
      dirty = false
      return
    } else if (preset()) {
      opts = { ...demo(), workflows }
      sourceKind = 'snapshot'
    } else if (mode === 'public') {
      const from = by('from').value.trim()
      const to = by('to').value.trim()
      if (!path || !validRef(from) || !validRef(to)) throw new Error(t('invalid'))
      identity(path, false)
      busy = true
      render()
      const [before, after] = await Promise.all([from, to].map((ref) => download(path, ref)))
      if (id !== revision) return
      opts = { before, after, target: path, workflows, label: from + ' → ' + to }
      sourceKind = 'live'
    } else {
      const before = by('before').value
      const after = by('after').value
      sourceKind = before === library.before && after === library.after ? 'example' : 'files'
      opts = { before, after, target: path, workflows }
    }
    loaded = bundle([analyze(opts)])
    dirty = false
  } catch (err) {
    if (id !== revision) return
    errorText = err.message
  } finally {
    if (id === revision) {
      busy = false
      render()
    }
  }
}
function setSample(key) {
  const sample = key === 'codecov' ? demo() : key === 'reusable' ? library : null
  exampleCaller = Boolean(sample)
  by('pr-url').value = ''
  by('target').value = sample?.target || ''
  by('caller').value = sample?.workflows[0].text || ''
  file = sample?.workflows[0].file || 'workflow.yml'
  by('from').value = key === 'codecov' ? refs[0].tag : ''
  by('to').value = key === 'codecov' ? refs[1].tag : ''
  by('before').value = key === 'reusable' ? sample.before : ''
  by('after').value = key === 'reusable' ? sample.after : ''
  by('caller').scrollTop = 0
  numbers()
  switchMode(key === 'reusable' ? 'local' : 'public')
  by('sample').value = key
  dirty = false
  if (sample) compare()
  else render()
}

async function readInto(id, f) {
  if (!f) return
  invalidate()
  const ticket = revision
  try {
    if (f.size > LIMIT) throw new Error(t('size'))
    const text = new TextDecoder('utf8', { fatal: true }).decode(await f.arrayBuffer())
    if (ticket !== revision) return
    by(id).value = text
    if (id === 'caller') {
      exampleCaller = false
      file = f.name
      numbers()
    }
    render()
  } catch {
    if (ticket !== revision) return
    errorText = t('size')
    render()
  }
}
function save(text, ext) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.download = 'usesdelta.' + ext
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

by('language').onclick = () => {
  lang = 1 - lang
  localize()
}
by('sample').onchange = (e) => setSample(e.target.value)
by('open-help').onclick = () => by('help').showModal()
by('close').onclick = () => by('help').close()
by('clear').onclick = () => {
  exampleCaller = false
  by('caller').value = ''
  file = 'workflow.yml'
  numbers()
  invalidate()
}
by('caller').onscroll = () => {
  by('gutter').scrollTop = by('caller').scrollTop
}
new ResizeObserver(() => {
  by('gutter').style.height = by('caller').clientHeight + 'px'
}).observe(by('caller'))
by('pick-pr').onclick = () => {
  by('pr-url').value = 'https://github.com/ddnet/ddnet/pull/7995'
  invalidate()
}
by('compare').onclick = async () => {
  await compare()
  if (loaded && matchMedia('(max-width: 820px)').matches)
    document.querySelector('.result').scrollIntoView({ block: 'start' })
}
by('view').onclick = () => {
  filter = filter === 'focus' ? 'all' : 'focus'
  render()
}
by('copy').onclick = async () => {
  if (!loaded) return
  const text = format(loaded, { format: 'markdown', lang })
  try {
    await navigator.clipboard.writeText(text)
    by('feedback').textContent = t('copied')
  } catch {
    save(text, 'md')
    by('feedback').textContent = t('fallback')
  }
}
by('save').onclick = () => save(format(loaded, { format: 'json' }), 'json')
for (const b of document.querySelectorAll('[data-mode]'))
  b.onclick = () => {
    if (b.dataset.mode !== mode) {
      if (
        b.dataset.mode !== 'pr' &&
        exampleCaller &&
        (b.dataset.mode === 'local' ? !by('before').value : !by('from').value)
      ) {
        by('target').value = ''
        by('caller').value = ''
        file = 'workflow.yml'
        exampleCaller = false
        numbers()
      }
      switchMode(b.dataset.mode)
      dirty = false
      render()
    }
  }
for (const b of document.querySelectorAll('[data-pick]'))
  b.onclick = () => {
    uploading = b.dataset.pick
    by('picker').value = ''
    by('picker').click()
  }
by('picker').onchange = (e) => readInto(uploading, e.target.files[0])
for (const e of document.querySelectorAll('.input input[type=text],.input textarea')) {
  e.oninput = () => {
    if (e.id === 'caller') {
      exampleCaller = false
      numbers()
    }
    if (e.id === 'target' && exampleCaller) {
      by('caller').value = ''
      file = 'workflow.yml'
      exampleCaller = false
      numbers()
    }
    invalidate()
  }
  if (e.tagName === 'TEXTAREA') {
    e.ondragover = (ev) => ev.preventDefault()
    e.ondrop = (ev) => {
      ev.preventDefault()
      readInto(e.id, ev.dataTransfer.files[0])
    }
  }
}
localize()
setSample('codecov')
