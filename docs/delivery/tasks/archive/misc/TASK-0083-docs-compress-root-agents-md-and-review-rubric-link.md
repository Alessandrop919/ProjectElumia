# TASK-0083: Docs: Compress Root `AGENTS.md` Always-On Context & Link Code Reviews to `REVIEW_RUBRIC.md`

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0083`
- **Tracking Issue:** `#125`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~55 lines`

## Technical Objective

Reduce per-turn always-on token consumption in root [AGENTS.md](../../../../../AGENTS.md) by ~25–30% (~8.0 KB -> ~5.6–6.0 KB) and eliminate context-routing pollution toward `AGENT_TOOLING.md` during code reviews, without weakening any approval gate, security rule, or operational invariant (multi-harness audit, `2026-12-19`):

1. **Eliminate internal duplications:**
   - Stack exclusions requiring an `Accepted` ADR and canonical product scope in `docs/product/PRODUCT_BRIEF.md` are stated across `Human Approvals` (items 1–2), `Target Stack & Routing`, and `Implementation`: state each once in its authoritative section and cross-reference cleanly.
   - Merge the two consecutive `Before editing` / `Before creating a file in an area` bullets into one atomic rule covering both edits and new files.
   - Tighten the `Branch/PR workflow & clean tree` bullet to concise declarative invariants (branch prefixes `feat|fix|docs|chore/<slug>`, orchestrator-only branch/per-task-commit/push/draft-PR after independent review + `In Review` sync, batch cap 1 User Story or 4 story-less tasks, human-only merge, zero scratch files).
2. **Positive deterministic CLI guidance:** in `Verification & truthfulness`, note `pnpm` workspace scripts / `npx --no-install` alongside the ban on automatic/interactive package downloads (`expo-doctor`, `eas-cli`, unconfigured runners).
3. **Fix review context routing (`Documentation & Independent Review`):**
   - Link code, schema, and task independent reviews directly to [docs/delivery/REVIEW_RUBRIC.md](../../../REVIEW_RUBRIC.md) and [docs/operations/MODEL_ROUTING.md](../../../../operations/MODEL_ROUTING.md) instead of `AGENT_TOOLING.md` (keep `AGENT_TOOLING.md` referenced only on line 3 for environment tooling and for `docs/designs/` EGM authoring/reviews), so code reviewers are never routed into 3,000+ tokens of EGM/portability prose.
   - Keep `EGM artifact directory: .dev/docs` verbatim at the bottom of `AGENTS.md` (verified required by the EGM plugin synthesizer).

## File Scope

- **Files to read before starting:** `AGENTS.md`, `docs/delivery/REVIEW_RUBRIC.md`, `docs/operations/MODEL_ROUTING.md`
- **Files to create / modify:**
  - Modify `AGENTS.md`
- **Files NOT to touch:** `apps/*/AGENTS.md`, `supabase/AGENTS.md`, `docs/operations/*` (`TASK-0084`, `TASK-0085`)

## Execution Plan

1. Build a rule-by-rule checklist of every invariant currently in `AGENTS.md` (5 Human Approvals, 4 Hard Prohibitions, Scope/English/Conflict/Precedence, Stack & Routing table, Implementation/Debugging/`shortcut:`/Package managers/Verification, Documentation/Independent review, `EGM artifact directory: .dev/docs`).
2. Compress prose and deduplicate repeated clauses per objective items 1–3, keeping Zero Proprietary Tool Names / Zero Concrete Model IDs.
3. Verify every checklist item survives with identical normative force and every relative link resolves from repository root.

## Verification and Test Plan

- **Commands to run:** verify every relative link in `AGENTS.md` resolves on disk; check byte size (`<= 6200` bytes) and confirm `EGM artifact directory: .dev/docs` is preserved verbatim.
- **Expected verification outcomes:** 100% of human gates, security prohibitions, precedence order, routing links (plus `REVIEW_RUBRIC.md` and `MODEL_ROUTING.md`), and `EGM artifact directory: .dev/docs` remain intact; zero proprietary tool or model names appear; file size drops by >= 1.8 KB.

## Security and Data Impact

- **Data / Auth / Storage:** none; all security, RLS, secret, and Git prohibitions are preserved verbatim in substance.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** accidentally dropping a subtle clause (e.g., standing user request to launch the isolated reviewer without re-asking, or orchestrator-only Git permissions) — prevented by the 1:1 pre/post invariant audit in step 1 & 3.
- **Rollback strategy:** revert `AGENTS.md`.

## Review

- [x] Independent review verdict: `PASS` (Round 1; zero findings; verified `6,070` bytes LF / `6,128` bytes CRLF, all 18 relative links, 1:1 governance invariant preservation, `REVIEW_RUBRIC.md`/`MODEL_ROUTING.md` routing, zero proprietary tool/model names, and verbatim `EGM artifact directory: .dev/docs`).
