# Orchid ts-rest Fork Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish `@orchid-security/ts-rest-{core,nest,open-api}@3.53.0` from `Orchid-Security/ts-rest`. The code is identical to upstream `3.53.0-rc.1`; only the names, publish config and the Nest 12 and Zod 4 peer ranges change. Then switch nodejs-shared, integrations, core and remote_runner to these packages with npm aliases, so no import changes.

**Architecture:**
- The fork keeps upstream's Nx, rollup and changesets build, trimmed to three libs.
- A dist-check script and a byte-diff against the upstream rc.1 tarballs prove the code is unchanged. A `nest-12` test project proves Nest 12 works.
- GitHub Actions run CI on every PR and run `changeset publish` to GitHub Packages on every push to `main`.
- Each consumer aliases `@ts-rest/*` to our packages, so a single core copy serves both our code and the adapters.

**Tech Stack:** pnpm 9.4 (fork) / pnpm 10.34.9 (consumers) / npm (remote_runner), Nx 17.1.1 + `@nx/rollup`, changesets, Jest, NestJS 11/12, GitHub Actions, GitHub Packages.

**Spec:** `docs/superpowers/specs/2026-11-30-orchid-ts-rest-fork-design.md` (read it first).

## Global Constraints

- Package names: `@orchid-security/ts-rest-core`, `@orchid-security/ts-rest-nest`, `@orchid-security/ts-rest-open-api`. Version: `3.53.0`, the same for all three.
- Registry: `https://npm.pkg.github.com`. Repository field: `https://github.com/Orchid-Security/ts-rest`.
- Inside the fork, source imports and the injected peer stay `@ts-rest/core`. Never rewrite them to `@orchid-security/...`.
- Peers in `ts-rest-nest`:
  - `@nestjs/common`: `^9.0.0 || ^10.0.0 || ^11.0.0 || ^12.0.0`
  - `@nestjs/core`: `^9.0.0 || ^10.0.0 || ^11.0.0 || ^12.0.0`
- Peer in `ts-rest-open-api`: `zod`: `^3.22.3 || ^4.0.0`.
- No behaviour change: aside from version and name strings, built JS must be byte-identical to `@ts-rest/*@3.53.0-rc.1`.
- Do not rewrite fork history. Make normal commits on branches and merge PRs; no squash-rewrite of `main` and no force-push.
- Pin GitHub Actions by SHA, using:
  - `actions/checkout@df4cb1c069e1874edd31b4311f1884172cec0e10 # v6.0.3`
  - `actions/setup-node@48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e # v6.4.0`
  - `pnpm/action-setup@b906affcce14559ad1aafd4ab0e942779e9f58b1 # v4.3.0`
- Commit subjects and PR titles: conventional commits, entirely lowercase, with the package or service as scope. Example: `feat(ts-rest-nest): allow nestjs 12 peers`. End every commit with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Push with `git push --no-verify`. Never `git commit --no-verify`.
- Consumer branch names include the Jira ticket ID, for example `chore/INT-XXXX-ts-rest-fork`. Ask Or for the ticket ID before creating the first consumer branch.
- Consumer repos: always branch from a fresh `origin/main`. The local checkouts of integrations and remote_runner are hundreds of commits behind.
- Exact pins in consumers: `npm:@orchid-security/ts-rest-<pkg>@3.53.0`. Never a range.

## Review Focus

1. **A second copy of core sneaks in.** A transitive dependency (for example an `@orchid-security/*` lib) resolves `@ts-rest/core` outside the override and gets the upstream package or a separate `@orchid-security/ts-rest-core` folder. Expected: exactly one core package in each install. Pinned by the "single core" checks in Tasks 6–9.
2. **The build changes behaviour without anyone noticing.** The rename or the Nx/rollup setup alters the emitted JS. Expected: dist JS equals the rc.1 tarballs. Pinned by `tools/scripts/diff-against-upstream.sh` in Task 2.
3. **The browser bundle breaks.** core's `orchid-webapp` bundles `@ts-rest/core` through Vite or webpack, and the alias must resolve there too. Pinned by the web app build step in Task 8.
4. **CI or Docker can't read the new packages** (missing package access grant or token scope). Expected: consumer CI and image builds go green with no new secrets. Pinned by Task 5's checklist and the CI-green steps in Tasks 6–9.
5. **Peer resolution complains or auto-installs.** pnpm's `auto-install-peers` or strict peers react to nest's injected `@ts-rest/core ~3.53.0` peer. Expected: no `@ts-rest` peer warnings on install. Pinned by the install-output checks in Tasks 6–8.

---

## Part 1: the fork (`/Users/or/repos/ts-rest`)

Work on branch `feat/orchid-ts-rest-fork`, cut from `main`. The spec and this plan live on `docs/orchid-fork-design`; merge that branch first or cherry-pick its commits.

### Task 1: Trim the repo to core, nest and open-api

**Files:**
- Delete:
  - `libs/ts-rest/{express,fastify,next,serverless,react-query,react-query-v5,vue-query,solid-query}`
  - `libs/example-contracts`, `libs/example-microservice`, `libs/non-strict-mode-test`, `apps/`, `prisma/`
  - `test-projects/` except `nest-11`
  - `docs/`, except `docs/superpowers/`
  - `tools/scripts/docs-redirects.ts`, `tools/workflows/nx-affected.ts`
- Modify:
  - `package.json`: remove `postinstall` (prisma) and the scripts that reference removed projects (`nest`, `docs:*`, `example-microservice:serve`, `ci:nx-affected`). Narrow `ts-rest:build-watch` to the three projects. Remove devDependencies used only by deleted projects.
  - `tsconfig.base.json` `paths`: keep only `@ts-rest/core`, `@ts-rest/nest` and `@ts-rest/open-api`.
  - `Makefile` `e2e`: only `nest-11` (and `nest-12` after Task 3).
  - `.changeset/*.md`: delete the entries for removed packages. Delete a changeset file once it has no entries left.
- Regenerate: `pnpm-lock.yaml`

**Interfaces:**
- Produces: Nx projects `ts-rest-core`, `ts-rest-nest` and `ts-rest-open-api` with `lint`, `test` and `build` targets. Builds go to `dist/libs/ts-rest/{core,nest,open-api}`.

- [ ] **Step 1: Record the baseline.** Run `pnpm install --frozen-lockfile && pnpm nx run-many -t lint,test,build --projects=ts-rest-core,ts-rest-nest,ts-rest-open-api`. Expected: PASS. Note the test counts per project.
- [ ] **Step 2: Delete and edit everything listed in Files.** Use `git rm -r`.
- [ ] **Step 3: Reinstall and rerun.** Run `pnpm install --no-frozen-lockfile`, then the Step 1 `nx run-many` command. Expected: PASS, with the same test counts as the baseline.
- [ ] **Step 4: Check that nothing references removed projects.** `git grep -nE "example-(contracts|microservice|nest|express)|@ts-rest/(express|fastify|next|serverless|react-query|vue-query|solid-query)" -- ':!**/CHANGELOG.md' ':!docs/superpowers'` returns no matches.
- [ ] **Step 5: Commit.** `git commit -m "chore(ts-rest): trim fork to core, nest and open-api"`

### Task 2: Rename, publish config, peer ranges and version 3.53.0

**Files:**
- Create: `tools/scripts/verify-dist.mjs`, `tools/scripts/diff-against-upstream.sh`, `.changeset/orchid-fork-3-53-0.md`
- Modify:
  - `libs/ts-rest/{core,nest,open-api}/package.json`: `name`, `publishConfig`, `repository`, and the peers from Global Constraints.
  - `.changeset/config.json`: `fixed` becomes `[["@orchid-security/ts-rest-*"]]`.
  - Remaining `.changeset/*.md`: rename the package keys.
  - `README.md`: add a top section "Orchid fork".

**Interfaces:**
- Consumes: Task 1's projects and dist paths.
- Produces:
  - `node tools/scripts/verify-dist.mjs`: exit 0 when valid; prints each failure and exits 1 otherwise.
  - `bash tools/scripts/diff-against-upstream.sh 3.53.0-rc.1`: exit 0 when identical. Both scripts are used by CI in Task 4.

- [ ] **Step 1: Write `tools/scripts/verify-dist.mjs`** (the failing check). It reads `dist/libs/ts-rest/{core,nest,open-api}/package.json` and asserts:
  - `name` equals `@orchid-security/ts-rest-<pkg>`, and `version` is the same in all three.
  - `publishConfig.registry === 'https://npm.pkg.github.com'`.
  - `repository.url` contains `github.com/Orchid-Security/ts-rest`.
  - core has no `@ts-rest/core` peer.
  - nest and open-api have `peerDependencies['@ts-rest/core'] === '~' + version.replace(/\.\d+$/, '.0')`.
  - nest has both `@nestjs/*` peers exactly as in Global Constraints. open-api has the `zod` peer exactly as in Global Constraints.
  - No `.js`, `.mjs`, `.cjs` or `.d.ts` file under the nest or open-api dist contains `@orchid-security/`.
- [ ] **Step 2: Run it.** `pnpm nx run-many -t build --projects=ts-rest-core,ts-rest-nest,ts-rest-open-api && node tools/scripts/verify-dist.mjs`. Expected: FAIL on the names, registry and peers.
- [ ] **Step 3: Edit the three `package.json` files and `.changeset/config.json`** as listed in Files. Rename the package keys in the remaining changesets.
  - Add `.changeset/orchid-fork-3-53-0.md` with a `minor` bump for all three packages. Message: "republish as @orchid-security/ts-rest-*; allow nestjs 12 and zod 4 peers".
  - The README section says that consumers must alias all three `@ts-rest/*` names, and shows the pnpm `overrides` and npm alias snippets.
- [ ] **Step 4: Version.** `pnpm changeset version && pnpm install --no-frozen-lockfile`. Expected: all three `package.json` files are at `3.53.0`, and the CHANGELOGs are updated.
- [ ] **Step 5: Rebuild and verify.** Rebuild, then run `node tools/scripts/verify-dist.mjs`. Expected: PASS.
- [ ] **Step 6: Write `tools/scripts/diff-against-upstream.sh <upstreamVersion>`.**
  - For each of core, nest and open-api: `npm pack @ts-rest/<pkg>@<upstreamVersion>` into a temp dir and extract it.
  - Diff every `*.js`, `*.mjs`, `*.cjs` and `*.d.ts` file against `dist/libs/ts-rest/<pkg>`.
  - Before diffing, normalise the version and package-name strings in both trees (replace `3.53.0-rc.1` and `3.53.0` with `VERSION`, and `@orchid-security/ts-rest-` with `@ts-rest/`).
  - Exit 1 on any difference, printing it.
- [ ] **Step 7: Run it.** `bash tools/scripts/diff-against-upstream.sh 3.53.0-rc.1`. Expected: exit 0. If anything differs, stop and report it to Or. Do not "fix" it by hand-editing the build.
- [ ] **Step 8: Run unit tests.** `pnpm nx run-many -t lint,test --projects=ts-rest-core,ts-rest-nest,ts-rest-open-api`. Expected: PASS.
- [ ] **Step 9: Commit.** `git commit -m "feat(ts-rest): publish as @orchid-security/ts-rest-* 3.53.0 with nestjs 12 and zod 4 peers"`

### Task 3: Nest 12 test project

**Files:**
- Create: `test-projects/nest-12/`. Copy `test-projects/nest-11`, then set `name: nest-12` and the `@nestjs/{common,core,platform-express,testing,cli,schematics}` dependencies to `^12.0.0`. Set `@types/node` to `^22.12.0` and add `"engines": { "node": ">=22.12" }`. Regenerate its `pnpm-lock.yaml`.
- Modify: `Makefile` (add `cd ./test-projects/nest-12 && make e2e`), `.nvmrc` (`22`), and root `package.json` `engines.node` (`>=22.12`).

**Interfaces:**
- Consumes: Task 2's dist. The test projects depend on `"@ts-rest/core": "file:../../dist/libs/ts-rest/core"`. The key stays `@ts-rest/*`, which mirrors how consumers alias.

- [ ] **Step 1: Create the project.** Copy and edit as listed. Keep `test/app.e2e-spec.ts` unchanged.
- [ ] **Step 2: Run both test projects.** Under Node ≥ 22.12, run `make e2e`. Expected: nest-11 and nest-12 both pass `pnpm test` and `pnpm build`.
- [ ] **Step 3: Check the resolved Nest version.** `cd test-projects/nest-12 && pnpm why @nestjs/core` shows `12.x`.
- [ ] **Step 4: Commit.** `git commit -m "test(ts-rest-nest): add nestjs 12 test project"`

### Task 4: CI and release workflows

**Files:**
- Create: `.github/workflows/build-test.yml`, `.github/workflows/release.yml`
- Modify: root `package.json` `release` script, which becomes `pnpm nx run-many --target=build --projects=ts-rest-core,ts-rest-nest,ts-rest-open-api && node tools/scripts/verify-dist.mjs && changeset publish`.

**Interfaces:**
- Consumes: `verify-dist.mjs`, `diff-against-upstream.sh` and `Makefile e2e`.

- [ ] **Step 1: Write `build-test.yml`.**
  - Triggers: `pull_request`, and `push` to `main`. Runner: `ubuntu-latest`. Use GitHub-hosted runners only; this is a public repo, so no self-hosted runners.
  - Setup: Node `22` and pnpm via the pinned actions, then `pnpm install --frozen-lockfile`.
  - Job `main`: `pnpm nx run-many -t lint,test,build --projects=ts-rest-core,ts-rest-nest,ts-rest-open-api`, then `node tools/scripts/verify-dist.mjs`.
  - Job `e2e`: matrix `project: [nest-11, nest-12]`. Build the libs, then `cd test-projects/${{ matrix.project }} && make e2e`.
  - No Nx Cloud.
- [ ] **Step 2: Write `release.yml`.**
  - Triggers: `push` to `main`, and `workflow_dispatch`. Permissions: `contents: write`, `packages: write`.
  - Setup: same as build-test. `setup-node` gets `registry-url: https://npm.pkg.github.com` and `scope: '@orchid-security'`.
  - Run upstream's workspaces rewrite: `sed -e "s;libs/ts-rest/\*;dist/libs/ts-rest/*;g"` on `package.json`.
  - Run `pnpm release` with `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`. `changeset publish` skips versions that already exist, so re-runs are safe.
  - Afterwards, push the tags `changeset publish` created: `git push --follow-tags --no-verify`.
- [ ] **Step 3: Validate the workflows locally.** `pnpm dlx @action-validator/cli .github/workflows/build-test.yml` and the same for `release.yml`. Expected: no errors.
- [ ] **Step 4: Commit, push, open the PR.**
  - Commit: `git commit -m "ci(ts-rest): add build-test and github packages release workflows"`
  - Push: `git push --no-verify -u origin feat/orchid-ts-rest-fork`
  - Open a PR to `Orchid-Security/ts-rest` `main` titled `feat(ts-rest): publish orchid fork 3.53.0`.
- [ ] **Step 5: Check CI.** Both jobs on the PR are green, including the nest-12 matrix leg.
- [ ] **Step 6: Or merges the PR.** Then check that `release.yml` succeeded and that `npm view @orchid-security/ts-rest-nest@3.53.0 peerDependencies --registry=https://npm.pkg.github.com` matches Global Constraints, plus `"@ts-rest/core": "~3.53.0"`.

### Task 5: Package access (Or, manual)

- [ ] **Step 1: Grant Actions read access.** In GitHub → Orchid-Security → Packages → each of `ts-rest-core`, `ts-rest-nest` and `ts-rest-open-api` → Package settings → Manage Actions access, add `nodejs-shared`, `integrations`, `core` and `remote_runner` with Read.
- [ ] **Step 2: Check the read-only tokens.** Confirm `NPM_RO_TOKEN` (used by remote_runner and core) and core's Docker `npm_token` can read them. Expected: `npm view @orchid-security/ts-rest-core@3.53.0 --registry=https://npm.pkg.github.com` succeeds with each token.
- [ ] **Step 3: Tell the executor access is done.** Tasks 6–9 must not start before this.

## Part 2: consumers

Every consumer task follows the same pattern:
- branch from a fresh `origin/main`
- alias the three packages
- install and check there is one core
- run the full checks
- open a PR and get CI green
- Or merges

Order: Task 6 → 7 → 8 → 9. Each one merges before the next starts.

Alias values used throughout:
```
"@ts-rest/core": "npm:@orchid-security/ts-rest-core@3.53.0"
"@ts-rest/nest": "npm:@orchid-security/ts-rest-nest@3.53.0"
"@ts-rest/open-api": "npm:@orchid-security/ts-rest-open-api@3.53.0"
```

**"Single core" check** (Tasks 6–8):
- `pnpm why @ts-rest/core` lists only `@orchid-security/ts-rest-core 3.53.0`.
- `grep -cE "/@ts-rest/(core|nest|open-api)@3\.5|^  '?@ts-rest/(core|nest|open-api)@3\.5" pnpm-lock.yaml` returns `0`.
- `find node_modules -path '*/@orchid-security/ts-rest-core/package.json' -not -path '*/.pnpm/*'` returns nothing (core must only be installed under the `@ts-rest/core` name).

### Task 6: nodejs-shared

**Files:** Modify `package.json` (add `pnpm.overrides` with the three aliases) and `pnpm-lock.yaml`. Leave the `pnpm-workspace.yaml` catalog unchanged; `^3.53.0-rc.1` stays.

- [ ] **Step 1: Add the overrides and install.** Run `pnpm install`. Expected: no peer warnings that mention `@ts-rest`.
- [ ] **Step 2: Run the "single core" check.** Expected: PASS.
- [ ] **Step 3: Run the full checks.** `pnpm nx run-many -t lint,test,build`. Expected: PASS, with the same test counts as on `origin/main`.
- [ ] **Step 4: Commit, push and open the PR.** Commit `chore(nodejs-shared): resolve ts-rest from orchid-security fork`, push with `--no-verify`, and open the PR. Expected: CI green. Or merges.

### Task 7: integrations

**Files:** Modify `package.json` (add the three aliases to the existing `pnpm.overrides`) and `pnpm-lock.yaml`.

- [ ] **Step 1: Add the overrides and install.** Run `pnpm install`. Expected: no `@ts-rest` peer warnings.
- [ ] **Step 2: Run the "single core" check.** Expected: PASS.
- [ ] **Step 3: Run the full checks.** `pnpm nx run-many -t lint,test,build`. Expected: PASS.
- [ ] **Step 4: Boot a service.** Boot one service locally per its docs, for example `entra-integration`. Expected: it starts, and a ts-rest route returns 200.
- [ ] **Step 5: Commit, push and open the PR.** Commit `chore(integrations): resolve ts-rest from orchid-security fork`, then PR. Expected: CI and image builds green. Or merges.

### Task 8: core

**Files:**
- Modify `package.json`: add the three aliases to the existing `resolutions`, and change the direct `@ts-rest/{core,nest,open-api}` dependencies from `3.53.0-rc.1` to the alias values.
- Regenerate `pnpm-lock.yaml`.

- [ ] **Step 1: Capture the OpenAPI baseline.** On `origin/main`, boot one service that serves Swagger via `libs/backend-services/src/swagger/swagger.config.ts`. Save its OpenAPI JSON to `/tmp/openapi-before.json`.
- [ ] **Step 2: Add the aliases and install.** Expected: no `@ts-rest` peer warnings.
- [ ] **Step 3: Run the "single core" check.** Expected: PASS.
- [ ] **Step 4: Run the full checks.** `pnpm nx run-many -t lint,test,build`, including the `orchid-webapp` build. Expected: PASS.
- [ ] **Step 5: Compare the OpenAPI document.** Boot the same service and save `/tmp/openapi-after.json`. Expected: `diff` prints nothing.
- [ ] **Step 6: Commit, push and open the PR.** Commit `chore(core): resolve ts-rest from orchid-security fork`, then PR. Expected: CI, including Docker image builds, green. Or merges.

### Task 9: remote_runner (npm)

**Files:** Modify `package.json`: change the direct `@ts-rest/core` and `@ts-rest/nest` dependencies to the alias values. Regenerate `package-lock.json`.

- [ ] **Step 1: Install.** `npm install`. Expected: success, using the existing `.npmrc` and `NPM_RO_TOKEN`-style auth.
- [ ] **Step 2: Check the resolved packages.** `npm ls @ts-rest/core @ts-rest/nest` shows only `npm:@orchid-security/ts-rest-*@3.53.0`, and `grep -c "registry.npmjs.org/@ts-rest/" package-lock.json` returns `0`.
- [ ] **Step 3: Run tests.** `npm run test`. Expected: PASS.
- [ ] **Step 4: Commit, push and open the PR.** Commit `chore(remote-runner): resolve ts-rest from orchid-security fork`, then PR. Expected: CI green. Or merges.
