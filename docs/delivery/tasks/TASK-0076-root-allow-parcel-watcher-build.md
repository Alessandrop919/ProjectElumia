# TASK-0076: Root: Allow the `@parcel/watcher` Build Script in the pnpm Workspace

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0076`
- **Tracking Issue:** `#114`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Assigned Role:** `Area Implementer`
- **Dependencies:** `none` (verification uses `.github/workflows/ci.yml` from `TASK-0073`, on the working branch)
- **Size estimate:** `1 file / ~3 lines`

## Technical Objective

The CI jobs `mobile` and `api-client` fail at `pnpm install --frozen-lockfile` with `ERR_PNPM_IGNORED_BUILDS` (`Ignored build scripts: @parcel/watcher@2.6.0`, run `50328722421`); locally it does not show because `node_modules` already exists. Approved by the user on `2026-12-18` (Human Approvals item 3): allow the build script of `@parcel/watcher` in `pnpm-workspace.yaml`, using the setting that pnpm `12.23.0` (`packageManager` in root `package.json`) reads for allowed builds. Allow only this package; do not disable the ignored-builds check globally.

## File Scope

- **Files to read before starting:** `pnpm-workspace.yaml`, root `package.json` (`packageManager`), `.github/workflows/ci.yml` (install steps)
- **Files to create / modify:** Modify `pnpm-workspace.yaml`
- **Files NOT to touch:** `pnpm-lock.yaml` unless pnpm itself rewrites it for this setting (report it); any `package.json`; `.github/workflows/**` (`TASK-0075`)

## Execution Plan

1. Find the pnpm 12 key for allowed builds (`pnpm help`/`pnpm config` output or `pnpm approve-builds` in a scratch clone); never accept interactive prompts or downloads in the repo.
2. Add the entry for `@parcel/watcher` only.
3. Verify a clean frozen install in a scratch clone, then push and read the CI run.

## Verification and Test Plan

- **Commands to run:** in a scratch clone outside the repo: `pnpm install --frozen-lockfile`; on the PR: `gh pr checks <n>`.
- **Expected verification outcomes:** the frozen install exits `0` without `ERR_PNPM_IGNORED_BUILDS`; CI jobs `mobile` and `api-client` pass the install step (any later red step is reported, not fixed here).

## Security and Data Impact

- **Data / Auth / Storage:** none. Allows one install script (`@parcel/watcher`, native file watcher used by the Expo toolchain) to run; scope limited to that package.
- **Dependencies introduced:** none; build-script approval granted by the user on `2026-12-18`.

## Risks and Rollback

- **Known risks:** the key name differs across pnpm majors; a wrong key is silently ignored, so the CI run is the proof.
- **Rollback strategy:** remove the entry.

## Review

- [x] Independent review verdict: `PASS` (no blocking findings; one non-blocking note on CRLF warning checked at commit).
