# TASK-0147: Docs: Clarify Mandatory Deep for Read-Only Endpoints and Re-Check Fixed Designs

- **ID:** `TASK-0147`
- **Tracking Issue:** `#227`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `docs`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~10 lines`

## Technical Objective

"Validation of user-owned data" is read inconsistently: `US-0028` read endpoints ran on `Deep`, while similar `US-0024` ones ran on a lower tier for both implementation and review. The last EGM stage of `US-0028` also produced 13 Major findings whose fixes were never re-checked. The user approved both rules below, including the relaxation for read-only endpoints.

## File Scope

- **Files to read before starting:** `docs/operations/MODEL_ROUTING.md`
- **Files to create / modify:** `docs/operations/MODEL_ROUTING.md`
- **Files NOT to touch:** `docs/operations/harness/claude-code.md` (`TASK-0152`), `docs/operations/harness/antigravity.md`, `AGENTS.md`

## Execution Plan

1. After the `Mandatory Deep` paragraph add: "Exception: a read-only endpoint on user-owned data, with no change to authentication, RLS, or schema, uses a `Standard` implementer and a `Deep` reviewer. Every other Mandatory Deep scope keeps a `Deep` implementer and reviewer."
2. Align the `Independent Reviewer` entries in the `Tier Criteria` table so that this case is not read as "a Standard change is reviewed at Standard".
3. Next to the `Escalation` rule add: after `Major` or blocking findings on a design are fixed, run one confirmation pass by an isolated reviewer on the changed sections only, before the Human Gate.
4. In `Model Routing` add: compare the exception with previous `Deep` implementations after 5 such tasks (cost, blocking findings, rounds), then keep or withdraw it.

## Verification and Test Plan

- **Commands to run:** `node scripts/verify-governance.mjs`.
- **Expected verification outcomes:** passes; no concrete model name is added (Rule 6); the reviewer floor (Rule 3) still holds; `harness/antigravity.md`, section `Mandatory Deep Routing`, does not contradict the exception (report it if it does).

## Security and Data Impact

- **Data / Auth / Storage:** no code change, but it relaxes the implementer tier in a sensitive area (approved by the user on `2026-12-24`); review it at `Deep`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a weaker implementation of ownership filters; mitigated by the `Deep` reviewer and by RLS.
- **Rollback strategy:** revert the commit.

## Review

- [x] Independent review verdict: `PASS` (round 1, `Deep`; two `Nice to have` items applied afterwards on the user's request, including `harness/antigravity.md`, outside the original File Scope; re-reviewed in round 2: `PASS`).
