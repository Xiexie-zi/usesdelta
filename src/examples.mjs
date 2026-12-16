export const target = 'codecov/codecov-action'
export const refs = [
  { tag: 'v3.1.6', sha: 'ab904c41d6ece82784817410c45d8b8c02684457' },
  { tag: 'v4.0.1', sha: 'e0b68c6749509c5f83f984dd99a76a1c1a231044' },
]

// Only the public interface names and runtime facts needed to replay this comparison.
// These are test projections, not distributable or runnable versions of the upstream actions.
const common =
  'token file files commit_parent directory dry_run env_vars fail_ci_if_error flags name os override_branch override_build override_commit override_pr root_dir slug url verbose version working-directory'
const removed =
  'functionalities full_report gcov gcov_args gcov_executable gcov_ignore gcov_include move_coverage_to_trash network_filter network_prefix override_tag swift swift_project upstream_proxy xcode xcode_archive_path xtra_args'
const added =
  'codecov_yml_path disable_file_fixes disable_search exclude handle_no_reports_found job_code override_build_url plugin plugins report_code use_legacy_upload_endpoint'
const shape = (keys, version) =>
  [
    'inputs:',
    ...[...common.split(' '), ...keys.split(' ')].sort().map((k) => '  ' + k + ': {}'),
    'runs:',
    '  using: ' + version,
  ].join('\n') + '\n'

export const snapshots = [shape(removed, 'node16'), shape(added, 'node20')]

export const demoWorkflow = [
  'name: Coverage',
  'on: [pull_request]',
  'jobs:',
  '  test:',
  '    runs-on: ubuntu-latest',
  '    steps:',
  '      - uses: codecov/codecov-action@v4.0.1',
  '        with:',
  '          files: coverage.xml',
  '          gcov: true',
  '          gcov_include: src/',
  '',
].join('\n')

export function demo() {
  return {
    before: snapshots[0],
    after: snapshots[1],
    target,
    label: refs.map((r) => r.tag).join(' → '),
    workflows: [{ file: 'coverage.yml', text: demoWorkflow }],
  }
}

export const library = {
  target: 'example/build/.github/workflows/publish.yml',
  label: 'v1 → v2',
  before: [
    'on:',
    '  workflow_call:',
    '    inputs:',
    '      version:',
    '        type: string',
    '    outputs:',
    '      location:',
    '        value: ${{ jobs.build.outputs.url }}',
  ].join('\n'),
  after: [
    'on:',
    '  workflow_call:',
    '    inputs:',
    '      version:',
    '        type: number',
    '    secrets:',
    '      REGISTRY_KEY:',
    '        required: true',
  ].join('\n'),
  workflows: [
    {
      file: 'publish.yml',
      text: [
        'on: push',
        'jobs:',
        '  publish:',
        '    uses: example/build/.github/workflows/publish.yml@v2',
        '    with:',
        '      version: stable',
        '  next:',
        '    needs: publish',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - run: echo "$URL"',
        '        env:',
        '          URL: ${{ needs.publish.outputs.location }}',
      ].join('\n'),
    },
  ],
}
