# Contributing to UsesDelta

Start with a tiny action or reusable workflow and a caller. A useful reproduction fits in a public issue with any tokens, private paths, organisation names and secret names replaced. Public GitHub pull requests are useful too. Please avoid posting a log or archive that contains private data.

## Run locally

Use Node.js 20 or newer and Git.

```sh
npm ci --ignore-scripts
npm run check
npm run lint
```

The test suite uses fixture repositories in temporary directories and stubbed HTTP responses. For a separate opt-in network check run `npm run smoke:live`. The [case study](docs/case-study.md) lists the public revisions and expected results.

## Make a change

1. Reproduce an incorrect result in `test/`. Include a negative control such as the same changed input with a caller that never used it.
2. For declarations edit `src/contracts.mjs`. For line matching see `src/callers.mjs`. The decision rules live in `src/engine.mjs`. Changes to one entry point should agree with the other two.
3. Run `npm run format` and `npm run check`. Commit the rebuilt `dist/` files along with the source. CI checks that a clean build produces the same bytes.
4. For UI changes open `dist/UsesDelta.html` in English and Chinese. Try the bundled examples offline, export JSON and select a caller line. A change to public PR mode should also be checked against a small public PR.
5. Explain the previous behavior and the scope of the fix in your pull request. Include changes in confidence or coverage that maintainers should understand.

## Release review

The repository owner reviews changes and publishes tagged releases. Before tagging, check both OS jobs and the pinned replay. Build the npm tarball with `npm pack`. Attach the browser page, CLI, tarball and SHA-256 checksums to the GitHub release. Keep the single-file downloads independently usable.
