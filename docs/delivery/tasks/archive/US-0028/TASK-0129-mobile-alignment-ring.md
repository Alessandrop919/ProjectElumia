# TASK-0129: Mobile: Alignment Ring Component

<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->

- **ID:** `TASK-0129`
- **Tracking Issue:** `#200`
- **Parent User Story:** `US-0028` (`#188`)
- **Status:** `Done` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `apps/mobile`
- **Dependencies:** `none`
- **Size estimate:** `1 file / ~110 lines`

## Technical Objective

Create `AlignmentRing`, an SVG ring that shows a `0–100` score or `—` and reads the score and its change as a sentence (`AC-9`, `AC-10`, `AC-12`).

## File Scope

- **Files to read before starting:**
  - [apps/mobile/AGENTS.md](../../../../../apps/mobile/AGENTS.md)
  - [us-0028-weekly-observatory-briefing.md](../../../../designs/features/us-0028-weekly-observatory-briefing.md) — Section 4.2 (lines 361–372)
  - `apps/mobile/src/features/workouts/ConstellationChart.tsx` (`react-native-svg` pattern)
- **Files to create / modify:**
  - Create `apps/mobile/src/features/observatory/AlignmentRing.tsx`
  - Tests: create `apps/mobile/src/features/observatory/__tests__/weekly-alignment-card.test.tsx`
- **Files NOT to touch:** `apps/mobile/package.json` (`react-native-svg` is installed), theme tokens, and screens.

## Execution Plan

1. Draw the track and progress arc with theme colors and a `size` prop.
2. Show the score or `—` and build the accessibility label.
3. Write the tests.

## Verification and Test Plan

- **Commands to run:** `pnpm run typecheck:mobile`, `pnpm run lint:mobile`, `pnpm --filter mobile run test`.
- **Expected verification outcomes:**
  - Scores `0`, `100`, and `null`; `null` shows `—`, never `0`.
  - The label covers a positive, negative, zero, and missing change.

## Security and Data Impact

- **Data / Auth / Storage:** `none`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** `0` and `null` looking alike; covered by tests.
- **Rollback strategy:** delete the component and its test.

## Review

- [x] Independent review verdict: `PASS` (round 2; resolved: missing test for an intermediate arc, unbounded text scaling inside the ring).
