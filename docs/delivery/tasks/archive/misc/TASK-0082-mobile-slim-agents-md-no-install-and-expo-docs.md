# TASK-0082: Mobile: Slim `apps/mobile/AGENTS.md` (Remove Mandatory Web-Fetch, `npx --no-install` & Lean EAS/Design)

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0082`
- **Tracking Issue:** `#124`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~45 lines`

## Technical Objective

Cut `apps/mobile/AGENTS.md` token overhead by ~50–55% (~1,470 -> ~650 tokens) and remove counterproductive instructions while preserving 100% of verified mobile invariants (multi-harness audit, `2026-12-19`):

1. **Replace mandatory pre-edit web-fetching (`Expo has changed`):** remove the blanket mandate to fetch `https://docs.expo.dev/versions/v<major>.0.0/` and `https://docs.expo.dev/llms.txt` before writing *any* Expo or React Native code (which fails in offline/read-only sandboxes and wastes thousands of tokens on routine edits). Replace it with a positive hierarchy: check installed versions in `apps/mobile/package.json` and TypeScript definitions in `node_modules/` first; fetch `https://docs.expo.dev/llms.txt` only when adopting unfamiliar Expo SDK APIs or diagnosing SDK mismatches.
2. **Deterministic no-download commands (`Commands`):** prefer `pnpm` scripts or `npx --no-install` (`npx --no-install tsc --noEmit`, `npx --no-install expo lint`, `npx --no-install jest`) for verification so missing binaries fail deterministically without interactive npm downloads; retain the fresh-clone `@elumia/api-client` `build` prerequisite and human-approval requirement for `npx expo install <package>`, `expo-doctor`, and `eas-cli`.
3. **Compress `Building with EAS` and `Design System & Visual Identity`:**
   - Reduce `Building with EAS` to one declarative rule: EAS is unconfigured (`eas.json` absent); never create `eas.json` or invoke `eas-cli` without explicit human approval.
   - Reduce `Design System & Visual Identity` to concise enforceable invariants pointing to [DESIGN_SYSTEM.md](../../../../designs/DESIGN_SYSTEM.md) (10 Space Themes — 5 Dark default `umbra`, 5 Light default `aphelion`; `brandAmber` accent; `IBM Plex Sans` + `JetBrains Mono` `tabular-nums`; zero ad-hoc hex colors or unapproved themes/features outside `PRODUCT_BRIEF.md` and `DESIGN_SYSTEM.md`), dropping the verbose enumeration of already-documented or *Future / Deferred* chart styles.
4. **Keep `Navigation & Routing` (`src/app/` Expo Router boundary) and `Rules` (CNG `ios/`/`android/` prohibition, dev build note for native modules) intact and concise.**

## File Scope

- **Files to read before starting:** `apps/mobile/AGENTS.md`, `apps/mobile/package.json`, `docs/designs/DESIGN_SYSTEM.md` (lines 1–45)
- **Files to create / modify:**
  - Modify `apps/mobile/AGENTS.md`
- **Files NOT to touch:** `AGENTS.md` (`TASK-0083`), `apps/mobile/README.md` (`TASK-0089`), source files under `apps/mobile/src/`

## Execution Plan

1. Rewrite `apps/mobile/AGENTS.md` applying objective items 1–4 in clean, declarative English.
2. Audit every removed sentence against `AGENTS.md` and `docs/designs/DESIGN_SYSTEM.md` to confirm zero governance loss.
3. Verify all relative Markdown links and verify `npx --no-install` flags work locally in `apps/mobile/` (or document exact working commands).

## Verification and Test Plan

- **Commands to run:** verify relative links resolve from `apps/mobile/`; run `pnpm run typecheck:mobile` (or `npx --no-install tsc --noEmit` from `apps/mobile/`) to confirm any updated command syntax in the `Commands` block actually works on Windows.
- **Expected verification outcomes:** `apps/mobile/AGENTS.md` is <= ~2,700 bytes (~700 tokens), every relative link resolves, every documented verification command runs cleanly without network downloads, and no mobile invariant is lost.

## Security and Data Impact

- **Data / Auth / Storage:** none. Using `npx --no-install` hardens verification against unintended remote package execution.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** if `npx --no-install expo lint` fails on pnpm's nested symlink layout when `expo` is resolved via workspace binaries, test the exact command in `apps/mobile/` before documenting it (use `pnpm --filter mobile exec ...` or `npx --no-install` only where verified).
- **Rollback strategy:** revert `apps/mobile/AGENTS.md`.

## Review

- [x] Independent review verdict: `PASS` (Round 1; zero findings; verified `2,655` bytes, all 5 relative links, mobile governance preservation, and `npx --no-install tsc --noEmit`, `expo lint`, `jest` 25/25 suites / 253/253 tests).
