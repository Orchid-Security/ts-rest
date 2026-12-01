# Orchid ts-rest fork — design

Date: 2026-11-30
Repo: `Orchid-Security/ts-rest` (GitHub fork of `ts-rest/ts-rest`)

## Intent

ts-rest is our contract layer: about 260 contract files, about 225 NestJS controllers, service-to-service clients, the React web app client, and OpenAPI generation across `core`, `integrations` and `nodejs-shared`. Upstream was archived on 2026-10-26, and its README says there will be no more releases, fixes or security updates. We are taking ownership of the code. There are three reasons:

1. **Unblock NestJS 12.** `@ts-rest/nest` declares peers `@nestjs/* ^9 || ^10 || ^11`. A spike showed that `3.53.0-rc.1` already runs on Nest 12.6.3 with Zod 4. Only the declared peer range blocks it.
2. **Be able to ship our own fixes.** We need a release path we control, so a future bug fix or security fix doesn't depend on anyone else.
3. **Protect against upstream loss or compromise.** If the maintainer deleted the repo or packages, or someone took over the npm account and published a malicious version, it must not reach us. We will consume only packages we publish under our own scope.

## Goals

- Publish `@orchid-security/ts-rest-core`, `@orchid-security/ts-rest-nest` and `@orchid-security/ts-rest-open-api` from this repo to GitHub Packages. CI does the publishing; nobody publishes from a laptop.
- **Release 3.53.0 (switch release):** the code is identical to upstream `3.53.0-rc.1` (this fork's `main`). The only changes are the package names, the publish config and the widened peer ranges below.
  - nest: `@nestjs/common` and `@nestjs/core` peers become `^9 || ^10 || ^11 || ^12`.
  - open-api: the `zod` peer becomes `^3.22.3 || ^4`.
- `nodejs-shared`, `integrations`, `core` and `remote_runner` resolve every `@ts-rest/*` package to our packages through overrides with npm aliases (pnpm in the first three, npm in remote_runner). No import in our code changes.
- After the switch, no package from upstream's `@ts-rest` npm scope remains in any of our lockfiles.
- CI on this repo runs lint, unit tests and builds on every PR. It runs the nest tests against both NestJS 11 and NestJS 12.

## Non-goals

- New features or API changes beyond the release above.
- **A Zod 4 default in `@ts-rest/open-api` (decided by Or).** The fork's only built-in transformer is for Zod 3 (`@anatine/zod-openapi`). core, the only repo that generates OpenAPI, already passes its own `ZOD_4_TRANSFORMER` and runs `hoistDefinitionsToComponents` (`libs/backend-services/src/swagger/`). If core later wants to move that into the fork, core owns that change.
- Keeping the other adapters (express, fastify, next, serverless, react-query, vue-query, solid-query) or the docs website.
- Publishing to the public npm registry.
- Migrating to oRPC or another library. That is a separate, later decision.
- Upgrading our services to NestJS 12. This work only removes the ts-rest blocker.
- Fixing the `RequestValidationError` vs `TsRestRequestValidationError` check in nodejs-shared's global filter. It is tracked separately.

## Anti-goals (failure even if it "works")

- **Behaviour changes in the switch release.** 3.53.0 must behave the same as the rc.1 we run today, so any regression after the switch can only come from packaging.
- **Two copies of core in one install.** If a consumer's dependency tree ends up with both `@ts-rest/core` (aliased) and `@orchid-security/ts-rest-core` as separate packages, `instanceof` checks and symbol identity can break, for example `TsRestException` and router type guards.
- **Breaking the web app.** `orchid-webapp` in core uses the core client in the browser.
- **Rewriting fork history.** Squashing or force-pushing would lose the ability to diff against upstream or cherry-pick from other forks.

## Constraints

- **Registry and auth:** GitHub Packages, scope `@orchid-security`. All three consumer repos already authenticate to it. Their `.npmrc` sets `minimum-release-age-exclude[]=@orchid-security/*`, so our releases are not held by the 24-hour cooldown.
- **Existing tooling:** the fork uses pnpm 9.4, Nx, changesets with a `fixed` group for `@ts-rest/*`, and Node 20.16 in `.nvmrc`. Upstream's CI was deleted in the final upstream commit; `.github/workflows/{build-test,prerelease,release}.yml` still exist at `HEAD~1` and can be restored and adapted.
- **Node version:** NestJS 12 tests need Node ≥ 22.12.
- **Cross-package imports:** nest and open-api import `@ts-rest/core` in source, 19 imports in total. Upstream's build injects a `@ts-rest/core ~<version>` peer at publish time.
- **Override locations in consumers:**
  - nodejs-shared: the `@ts-rest/*` versions are in the `pnpm-workspace.yaml` catalog, currently `^3.53.0-rc.1`, a range that `3.53.0` satisfies. That catalog feeds the `peerDependencies` of the published shared libs.
  - integrations: `package.json` `pnpm.overrides`.
  - core: `package.json` overrides or resolutions.
  - remote_runner: **npm**, not pnpm. It uses `package-lock.json`, its `.npmrc` sets `legacy-peer-deps=true`, and it depends on `@ts-rest/core` and `@ts-rest/nest` `^3.53.0-rc.1`. It already installs 9 `@orchid-security/*` packages; CI authenticates with `secrets.NPM_RO_TOKEN`. Use npm's top-level `overrides` with `npm:` aliases.
- **Action pinning:** GitHub Actions are pinned by commit SHA, following nodejs-shared's convention.
- **Commit and PR titles:** conventional commits, all lowercase, with the package or service as scope, for example `feat(ts-rest-nest): allow nestjs 12 peers`.

## Approaches considered

- **A — the fork repo is the source of truth, with its own CI and publishing (chosen).** It keeps upstream's history, tests and build setup, so our changes stay small and reviewable against upstream. The cost is one more repo and pipeline to maintain.
- **B — copy the three packages into nodejs-shared as libs.** This reuses the existing release pipeline. The cost is losing git history, and a large reformatting and lint PR to meet nodejs-shared's rules. Rejected.
- **C — keep the fork only as a backup and keep installing upstream npm packages, pinned.** This protects the source only. It can't ship fixes and doesn't remove the risk of a hijacked maintainer account. Rejected.

## Decisions made

- **Approach A** (chosen by Or).
- **Package names:** `@orchid-security/ts-rest-core`, `@orchid-security/ts-rest-nest`, `@orchid-security/ts-rest-open-api`.
- **Internal import name stays `@ts-rest/core`.** Inside the fork, nest and open-api keep importing `@ts-rest/core` and declare their peer on that name. Consumers must alias all three names. That way one aliased core package serves our code and the adapters, which avoids the two-copies anti-goal. The fork's README must state this requirement.
- **One release:** 3.53.0, the switch, with no behaviour change. The three packages are versioned in lockstep through the changesets `fixed` group.
- **Consumer wiring:** pnpm overrides with npm aliases, for example `"@ts-rest/core": "npm:@orchid-security/ts-rest-core@3.53.0"`, placed wherever each repo keeps its overrides today. Versions are pinned exactly.
- **nodejs-shared keeps a plain range in its catalog.** The alias goes in a separate pnpm `overrides` entry, so only nodejs-shared's own install changes and no shared lib needs a new release. (Claude's call: an alias in the catalog would leak into the published peers and could cause two copies of core in consumers that haven't switched yet.)
- **remote_runner is in scope** (decided by Or), so the "no upstream `@ts-rest` in our lockfiles" goal covers all four repos.
- **Rollout order:**
  1. Publish 3.53.0 from the fork.
  2. **Or grants package access.** In each of the three packages' GitHub settings, Or gives nodejs-shared, integrations, core and remote_runner Actions read access, and confirms that the read-only tokens (`NPM_RO_TOKEN`, and core's Docker `npm_token`) can install them. Nothing changes in a consumer repo until this is done.
  3. Switch the consumers one at a time: nodejs-shared, then integrations, then core, then remote_runner.
- **Repo visibility:** stays public. The code is MIT and upstream was public, and the repo holds no secrets. (Claude's call; Or can override.)

## Verification

- **Fork CI:** lint, test and build pass. The nest tests pass on NestJS 11 and on 12.
- **Each consumer, at the switch:**
  - `pnpm why @ts-rest/core` (and nest, open-api) shows only our aliased packages, and the lockfile has no tarball URLs from `registry.npmjs.org/@ts-rest/`.
  - Full unit and integration tests pass.
  - Every service boots.
  - core's web app builds.
  - CI, including Docker image builds, installs the new packages with the existing tokens.
  - In remote_runner, `npm ls @ts-rest/core @ts-rest/nest` shows only the aliased packages.
- **core's generated OpenAPI document** is byte-identical before and after the switch.

## Left to the builder

- How to trim the repo: which apps, test-projects, examples, docs and tooling to delete, as long as everything core, nest and open-api need for build and test stays. Trim with normal commits.
- How CI tests NestJS 11 and 12, for example a matrix job using a pnpm override or a dedicated test project.
- The release mechanism: changesets action on merge to main, or a manual `workflow_dispatch` as in nodejs-shared. It must publish only from `main`, only from CI, using `GITHUB_TOKEN` with `packages: write`.
- How to inject the publish-time peer on `@ts-rest/core` and the `publishConfig`/`repository` fields needed to link the packages to this repo.
- Whether to bump the fork's Node and pnpm versions (Node ≥ 22.12 is needed for the Nest 12 tests).
