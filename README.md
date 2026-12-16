# UsesDelta

[![CI](https://github.com/Xiexie-zi/usesdelta/actions/workflows/ci.yml/badge.svg)](https://github.com/Xiexie-zi/usesdelta/actions/workflows/ci.yml)
[![MIT](https://img.shields.io/badge/license-MIT-096b59)](LICENSE)
[简体中文](README.zh-CN.md) · [Download the browser app](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/UsesDelta.html) · [Case study](docs/case-study.md)

**Which lines of my workflow need attention after this GitHub Actions upgrade?**

UsesDelta compares the old and new declarations of an action or reusable workflow with what your caller actually passes and reads. It groups related findings by changed field and points to each affected line. No model, token or installation is needed for the browser version.

[![UsesDelta showing two removed Codecov inputs in an example caller](docs/preview.png)](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/UsesDelta.html)

## Try it in a minute

1. Download [UsesDelta.html](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/UsesDelta.html) and open it in a modern browser. The bundled example works offline.
2. Click `coverage.yml:10`. Remove the `gcov` line and compare again. The affected count drops from two to one.
3. Select **Public PR** and paste a GitHub pull request URL, or try **DDNet #7995**. Open a line number to inspect the proposed source on GitHub. Use **Local YAML** for private files.

In a [pinned replay of DDNet's upgrade](docs/case-study.md), Codecov removed 17 inputs. The downstream workflow still passed two of them at six locations. That is the difference between reviewing upstream changes and finding which calls to edit.

## CLI

Download [usesdelta.cjs](https://github.com/Xiexie-zi/usesdelta/releases/latest/download/usesdelta.cjs). It runs with Node.js 20+ and has no install step. In a source checkout use `node dist/usesdelta.cjs`.

```sh
# Offline example
node usesdelta.cjs demo

# Public PR, Markdown output, report findings without failing on them
node usesdelta.cjs github https://github.com/ddnet/ddnet/pull/7995 --format markdown --fail-on never

# Public action versions against your own caller
node usesdelta.cjs diff actions/labeler@v4.3.0 v5.0.0 --workflow .github/workflows/labels.yml

# Two local declarations. Omit --workflow to review the whole interface.
node usesdelta.cjs diff old/action.yml new/action.yml --workflow ci.yml --uses owner/repo

# Local workflow snapshots or local Git history, with explicit public dependency lookups
node usesdelta.cjs check before.yml after.yml --allow actions/checkout,actions/setup-node
node usesdelta.cjs pr --base origin/main --head HEAD --allow actions/checkout
```

- `diff` accepts a repo subpath or `owner/repo/.github/workflows/file.yml@ref`. Use `--workflow` repeatedly or point it at a workflow directory or repo root. It examines every matching caller path regardless of the caller's current ref. Supply `--uses` when local inputs match more than one dependency.
- `check`, `pr` and `github` pair calls in the same job by dependency path and use stable step IDs to distinguish multiple prior versions. They inspect the proposed caller. `pr` reads modified workflow files between the Git merge base and head without checking out either revision.
- Add `--format json` for all findings, `--format markdown` for a review summary, `--all` to include non-priority changes or `--lang zh` for Chinese. `--help` lists options.
- Exit codes are **0** below threshold, **1** at or above threshold and **2** for invalid input or an incomplete check. The offline `demo` exits 0. `--fail-on impact` is the default. Choose `review` for stricter checks or `never` for reporting. Incomplete checks still return 2.

## Add a PR check

Use a checkout with both commits available. Adjust `allow` to the public repositories used by your workflows.

```yaml
name: Review action upgrades
on: pull_request
permissions:
  contents: read
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: Xiexie-zi/usesdelta@v0.1.0
        with:
          allow: actions/checkout,actions/setup-node,codecov/codecov-action
          fail-on: impact
```

The [action](action.yml) writes a job summary and numeric outputs `impact`, `review`, `unused`, `info`, `compared` and `incomplete`. Counts refer to changed declarations per version pair, with individual locations inside each finding. A job with `compared=0` found no matched upgrades. It does not certify the workflow.

## Interpreting findings

| Group | Meaning |
| --- | --- |
| Affected | A removed input or secret is passed, a removed output is read, a required field lacks a default and is omitted, or a supplied input changes type. Without a caller these are potential interface breaks. |
| Review | Runtime changes, newly deprecated inputs, changed defaults used by a caller and some indirect references such as inherited secrets. |
| No direct match | The change has no direct match in this caller. For example, the caller sets an explicit value for an input whose default changed. |
| Informational | New optional fields, new outputs or relaxed requirements. |

GitHub [does not automatically enforce every action input marked required](https://docs.github.com/en/actions/reference/workflows-and-actions/metadata-syntax). A change can produce a warning or a silent behavior change. Keep your workflow tests and read the upstream migration guide. [actionlint](https://github.com/rhysd/actionlint) is a useful companion for checking workflow syntax and expressions.

## Scope and data handling

If the PR lookup returns HTTP 403 or 429, check the [GitHub API limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). The anonymous allowance can be shared across a network. Wait for the reset or use **Local YAML** with two files. No account token is needed. A normal 403 can also mean the repository is inaccessible.

- Local comparisons read the supplied YAML files. Public refs use `raw.githubusercontent.com`. Public PR mode also reads `api.github.com` without authentication. It fetches public PR metadata, changed workflows and declarations of matched upgrades. It never uploads your pasted files or executes the reviewed actions. Public lookups are subject to GitHub rate limits.
- In local Git and workflow-pair modes, missing permission for a lookup is an incomplete result. `--online` or Action input `allow: '*'` enables lookups of all paired dependencies, including their repository names, paths and refs. Use a narrow allowlist in private projects. Reports include filenames, identifiers, secret **names** and lines. Input and secret values are omitted.
- Only modified workflow files and matched remote ref changes are reviewed automatically. Added, deleted or renamed files, renamed jobs, local actions and Docker image changes fall outside that pairing. Compare local metadata directly if needed. Refs are resolved at review time. Prefer commit SHAs for repeatable results.
- The parser handles static dot and bracket references, common `if` conditions and composite callers. It cannot evaluate arbitrary expressions, runtime behavior, dynamically produced outputs or nested call graphs. YAML aliases, incomplete comparisons and ambiguous old refs are reported explicitly.
- Limits include 1 MiB per YAML document, 32 grouped upgrades, 25 modified workflows per public PR, 80 per local Git comparison and 300 changed files per public PR. Large public API responses can exceed the 6 MiB response limit.

[Contributing](CONTRIBUTING.md) · [Changes](CHANGELOG.md) · [MIT license](LICENSE) · [Third-party notices](THIRD_PARTY.md)
