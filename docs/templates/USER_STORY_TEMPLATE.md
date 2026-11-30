# US-NNNN: [Short User Story Title]

- **ID:** `US-NNNN`
- **Tracking Issue:** `[#N | pending]`
- **Status:** `Draft` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Priority:** `[High | Medium | Low]`
- **Impacted Areas:** `[mobile | api | supabase | api-client]`
- **Origin / Product Vision:** `[docs/product/PRODUCT_BRIEF.md](../../product/PRODUCT_BRIEF.md) — Section / Requirement reference`
- **Related Designs / ADRs:** `[Links to docs/designs/..., docs/designs/features/..., and docs/architecture/adr/...]`

## Statement

**As a** `[user role or actor]`
**I want** `[requested capability or action]`
**So that** `[expected value or outcome]`

## Context

[Brief functional context grounded strictly in approved requirements from `docs/product/PRODUCT_BRIEF.md`. Do not introduce speculative implementation details.]

## Acceptance Criteria

Every criterion must be objectively verifiable through automated tests or inspection:

1. **AC-1:** Given `[precondition]`, when `[action]`, then `[observable outcome]`.
2. **AC-2:** Given `[precondition]`, when `[action]`, then `[observable outcome]`.

## Out of Scope

- [What is explicitly NOT included in this user story.]
- [Components excluded from initial scope if relevant (e.g., Redis, dedicated workers, microservices).]

## Dependencies and Constraints

- **Story / ADR dependencies:** `[none | list]`
- **Technical and security constraints:** `[authentication, PostgreSQL RLS, payload validation, Storage policies, mobile/web compatibility]`

## Derived Tasks

- `[ ]` `[TASK-NNNN]` — `[Title]` (see [TASK_TEMPLATE.md](TASK_TEMPLATE.md))

## Definition of Ready Checklist

<!-- Note: adjust relative paths below (e.g., ../../delivery/...) when instantiating under docs/requirements/user-stories/ -->
Before transitioning to `Ready`, verify every item in [DEFINITION_OF_READY.md](../delivery/DEFINITION_OF_READY.md):

- `[ ]` Requirement approved by the user in `docs/product/PRODUCT_BRIEF.md` with no blocking ambiguities.
- `[ ]` Testable acceptance criteria and explicit *Out of Scope* defined.
- `[ ]` Dependencies, API/data contracts, and security controls clarified.
