# Replaying a workflow upgrade

[DDNet PR #7995](https://github.com/ddnet/ddnet/pull/7995) updated several actions. A later [DDNet report](https://github.com/ddnet/ddnet/issues/8247) describes warnings for two Codecov inputs. An [upstream issue](https://github.com/codecov/codecov-action/issues/1247) documents one of the warnings separately.

The question for a reviewer is which lines of the proposed change still supply inputs missing from the new action metadata.

## Reproduce the comparison

Run the following in a clone with Node.js 20+.

```sh
npm ci --ignore-scripts
npm run smoke:live
```

The [replay script](../scripts/live.mjs) reads specific public YAML files over HTTPS. It never checks out or runs third-party code. It verifies the offline example against the full input and output name sets and the observed differences, then compares these versions.

| Reference | Before | After |
| --- | --- | --- |
| DDNet caller | [build.yml at 4760ff7](https://github.com/ddnet/ddnet/blob/4760ff71c7d79e0ab7d89d71b459d3af31488959/.github/workflows/build.yml) | [build.yml at 0e0ebe9](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml) |
| Codecov declarations | [v3.1.6](https://github.com/codecov/codecov-action/blob/ab904c41d6ece82784817410c45d8b8c02684457/action.yml) | [v4.0.1](https://github.com/codecov/codecov-action/blob/e0b68c6749509c5f83f984dd99a76a1c1a231044/action.yml) |

The original workflow used movable v3 and v4 tags. For repeatability the fixture uses two concrete releases. The historical runner's exact resolved commits are unknown.

## What it catches

Codecov removed 17 declared inputs in that comparison. Three matching calls in the proposed DDNet file use two of those inputs, at six distinct lines.

| Removed input | References in the proposed workflow |
| --- | --- |
| `gcov` | [158](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml#L158), [175](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml#L175), [211](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml#L211) |
| `gcov_include` | [159](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml#L159), [176](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml#L176), [212](https://github.com/ddnet/ddnet/blob/0e0ebe9aeaf88104f5f9988c352bcc1552157f83/.github/workflows/build.yml#L212) |

The result is two affected declarations. Each contains three locations. A runner warning can coexist with a successful upload. This test makes no prediction about that upload or its authentication.

The browser's **Public PR** mode and `node dist/usesdelta.cjs github https://github.com/ddnet/ddnet/pull/7995 --fail-on never` look up the tags as they resolve today. Counts can change. The default offline demo uses an illustrative caller and a compact projection of the two pinned Codecov interfaces.

## Negative control

[actions/labeler v4.3.0](https://github.com/actions/labeler/blob/ac9175f8a1f3625fd0d4fb234536d26811351594/action.yml) and [v5.0.0](https://github.com/actions/labeler/blob/8558fd74291d67161a8a78ce36a881fa63b766a9/action.yml) declare different defaults for `dot`. The replay compares two small callers. When `dot` is omitted the default change needs review. When `dot: false` is supplied explicitly it is excluded from the priority list.

These are historical reproductions using public data. No affiliation, adoption or endorsement by the upstream projects is implied.
