# ADR-NNNN: [Short Decision Title]

- **ID:** `ADR-NNNN`
- **Status:** `Proposed` <!-- Proposed | Accepted | Deprecated | Superseded by ADR-XXXX -->
- **Date:** `YYYY-MM-DD`
- **Author / Proposer:** `[Role or name]`
- **Human Decision-Maker:** `[Pending approval | Name]`
- **Related Documents:** `[Links to PRODUCT_BRIEF.md, design docs, user stories, or other ADRs]`

## Context and Problem Statement

[Describe the concrete technical or architectural problem, the current repository state, and why an explicit decision is required.]

## Constraints and Decision Drivers

- **Alignment with initial stack:** compatibility with React Native/Expo/TypeScript (`apps/mobile/`), Python/FastAPI (`apps/api/`), and Supabase PostgreSQL/Auth/Storage (`supabase/`).
- **Initial scope exclusions:** confirm that the proposal does not introduce Redis, dedicated asynchronous workers, or microservices — or explicitly justify why deviating from initial boundaries is necessary.
- **Additional drivers:** [performance, security, cost, portability, maintainability, mobile/web platform constraints].

## Considered Options

### Option A: [Option Name]

- **Description:** [How it works in practice.]
- **Pros:** [Objective benefits.]
- **Cons:** [Drawbacks, complexity, or cost.]

### Option B: [Option Name]

- **Description:** [How it works in practice.]
- **Pros:** [Objective benefits.]
- **Cons:** [Drawbacks, complexity, or cost.]

## Decision

[State the selected option and core technical rationale. Finalize transition to `Accepted` only after explicit human approval.]

## Consequences

- **Positive:** [Expected benefits.]
- **Negative / Trade-offs:** [Accepted limitations, technical debt, or added complexity.]
- **Risks and Mitigations:** [Residual risks and how they are contained.]

## Repository Impact

- **Code / Packages affected:** `[paths]`
- **Data Schema / Auth / Storage:** `[none | details]`
- **Security:** `[required controls]`
- **Documentation to update:** `[docs/INDEX.md, README.md contracts, design docs]`

## Re-evaluation Triggers

[Objective conditions under which this ADR should be revisited or superseded in the future.]
