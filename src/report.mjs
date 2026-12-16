export const messages = {
  removed: ['Removed', '已移除'],
  'required-added': ['New required field', '新增必填项'],
  required: ['Now required', '改为必填'],
  type: ['Type changed', '类型变更'],
  default: ['Default changed', '默认值变更'],
  deprecated: ['Now deprecated', '已弃用'],
  changed: ['Runtime changed', '运行时变更'],
  added: ['Added', '新增'],
  relaxed: ['No longer required', '改为可选'],
}
export const statusText = {
  impact: ['Affected', '直接影响'],
  review: ['Review', '需复核'],
  unused: ['No direct match', '未直接用到'],
  info: ['Informational', '其他变更'],
}
const tips = {
  removed: [
    'Remove this input or check the migration guide for its replacement.',
    '删去此参数，或查阅迁移说明确认替代写法。',
  ],
  output: [
    'Update the output reader or retain a compatible version.',
    '修改读取旧输出的表达式，或保留兼容的版本。',
  ],
  secret: [
    'Check the called workflow’s secret mapping and update the caller.',
    '核对被调用工作流的密钥名称，更新调用处的映射。',
  ],
  required: [
    'Supply the newly required field. Action metadata alone does not enforce it.',
    '补齐新必填项。普通 Action 的必填声明不一定会触发运行错误。',
  ],
  requiredWorkflow: [
    'Provide the required input when calling this workflow.',
    '调用此工作流时传入新要求的参数。',
  ],
  type: [
    'Check the supplied value or expression against the new type.',
    '确认调用处传入的值或表达式符合新类型。',
  ],
  default: ['If the old behavior matters, set the value explicitly.', '如需保持原行为，请显式传入参数。'],
  deprecated: [
    'Check the upstream deprecation and plan the replacement.',
    '查看上游弃用说明，确认替代方案。',
  ],
  runtime: [
    'Check runner support for the new runtime, especially on self-hosted runners.',
    '确认运行器支持新版本，尤其是自托管运行器。',
  ],
  dynamic: [
    'A dynamic expression may read this output. Check it manually.',
    '动态表达式可能读取该输出，请人工核对。',
  ],
  inherit: [
    'Inherited secret names cannot be resolved statically.',
    '调用方使用了密钥继承，无法静态判断是否满足要求。',
  ],
  unused: ['No direct use found in the supplied workflow scope.', '所选工作流范围内未发现直接关联。'],
  info: ['No migration indicated by this declaration alone.', '仅凭该项声明变化，无需调整调用。'],
}
export function title(d, lang = 0) {
  const suffix = d.from ? ' · ' + d.from + ' → ' + d.to : ''
  return messages[d.rule.split('.')[1]][lang] + suffix
}
export function hint(d, kind, lang = 0) {
  let r = d.rule.split('.')[1]
  if (['info', 'unused'].includes(d.status)) r = d.status
  else if (d.sites.length && d.sites.every((s) => s.why === 'dynamic')) r = 'dynamic'
  else if (d.sites.length && d.sites.every((s) => s.why === 'inherit')) r = 'inherit'
  else if (d.group === 'runs') r = 'runtime'
  else if (d.group === 'outputs') r = 'output'
  else if (d.group === 'secrets') r = 'secret'
  else if (r.startsWith('required')) r = kind === 'workflow' ? 'requiredWorkflow' : 'required'
  return tips[r][lang]
}
export const summary = (totals, lang = 0) =>
  Object.keys(statusText)
    .map((k) => statusText[k][lang] + ' ' + totals[k])
    .join(' · ')

export function clean(s) {
  return String(s).replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '?')
}

export function sourceURL(pr, site) {
  return (
    'https://github.com/' +
    pr.repo +
    '/blob/' +
    pr.head +
    '/' +
    site.file.split('/').map(encodeURIComponent).join('/') +
    '#L' +
    site.line
  )
}

export function comparisonURL(r) {
  if (!r.refs || !r.target || r.target.startsWith('./')) return null
  const name = r.target.split('/').slice(0, 2).join('/')
  return (
    'https://github.com/' +
    name +
    '/compare/' +
    encodeURIComponent(r.refs.from) +
    '...' +
    encodeURIComponent(r.refs.to)
  )
}

export function format(data, { format = 'text', all = false, lang = 0 } = {}) {
  if (format === 'json') return JSON.stringify(data, null, 2) + '\n'
  if (!['text', 'markdown'].includes(format)) throw new Error('Format must be text, markdown or json.')
  const md = format === 'markdown'
  const quote = (value) => (md ? '`' + clean(value).replace(/[`<>]/g, '?') + '`' : clean(value))
  const lines = [(md ? '## ' : '') + 'UsesDelta', '', summary(data.totals, lang), '']
  const pr = data.pullRequest
  if (pr)
    lines.push(
      'https://github.com/' +
        pr.repo +
        '/pull/' +
        pr.number +
        ' · ' +
        (lang ? '已修改的工作流 ' : 'Modified workflows ') +
        pr.modifiedWorkflows,
      '',
    )
  if (!data.reports.length && !data.warnings.length)
    lines.push(
      lang ? '同一任务内未匹配到更换版本的远程调用。' : 'No paired remote ref changes in matching jobs.',
    )
  for (const w of data.warnings) {
    lines.push(
      '- ' +
        (lang ? '未完成 ' : 'INCOMPLETE ') +
        quote(w.file + (w.line ? ':' + w.line : '')) +
        ' · ' +
        quote(w.message),
    )
  }
  for (const r of data.reports) {
    const caption =
      r.mode === 'caller'
        ? lang
          ? r.matched + ' 个调用'
          : r.matched + ' call(s)'
        : lang
          ? '仅比较接口'
          : 'interface only'
    lines.push(
      (md ? '### ' : '') +
        quote(r.target || r.kind) +
        (r.label ? ' ' + quote(r.label) : '') +
        ' · ' +
        caption,
      '',
    )
    const href = comparisonURL(r)
    if (href && md) lines.push('[' + (lang ? '上游代码对比' : 'Upstream comparison') + '](' + href + ')', '')
    if (!r.changes.length) lines.push(lang ? '已检查的声明未变。' : 'No changes in the checked declarations.')
    let hidden = 0
    for (const d of r.changes) {
      if (!all && ['unused', 'info'].includes(d.status)) {
        hidden++
        continue
      }
      lines.push(
        '- ' +
          statusText[d.status][lang] +
          ' · ' +
          quote(d.group + '.' + d.name) +
          ' · ' +
          title(d, lang) +
          (lang ? '。' : '. ') +
          hint(d, r.kind, lang),
      )
      for (const s of d.sites) {
        const location = quote(s.file + ':' + s.line)
        const link = pr && md ? '[' + location + '](' + sourceURL(pr, s) + ')' : location
        lines.push('  - ' + link + ' · ' + quote(s.job + (s.step ? '/' + s.step : '')) + ' (' + s.why + ')')
      }
    }
    if (hidden)
      lines.push(
        '',
        lang
          ? '另有 ' + hidden + ' 项变化，使用 --all 展开。'
          : hidden + ' additional change(s). Use --all to include them.',
      )
    lines.push('')
  }
  lines.push(
    lang
      ? '仅比较元数据。未运行工作流，无法保证升级成功。'
      : 'Metadata only. No workflow was run. Behavior changes can still require migration.',
  )
  return lines.join('\n') + '\n'
}
