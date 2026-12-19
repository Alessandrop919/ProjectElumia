# Claude Code Model Mapping (`harness/claude-code.md`)

Claude Code resolution of the tiers defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md), which owns all routing rules.

## Primary Session

| Workflow Phase | Model | Effort |
| :--- | :--- | :--- |
| **Phases 1–2** | Opus 5.5 | `medium` |
| **Phase 3** | Sonnet 5.5 *(or Opus 5.5 only when architectural choices remain open)* | `medium` |
| **Phases 4–6** | Sonnet 5.5 | `medium` |

## Subagents

Pass both `model` and `effort` in every `Agent` call:

| Tier | `model` | `effort` | Notes |
| :--- | :--- | :--- | :--- |
| Economy | `haiku` | `medium` | Lookups and check runs; single-file mechanical edits are done inline by the orchestrator. |
| Standard | `sonnet` | `medium` | Single-area implementers, rubric-driven Goldfish reviewers, `egm-synthesizer`, `egm-bootstrap-orchestrator`, and browser UI tasks. |
| Deep | `opus` | `medium` | `egm-design`, `egm-zoom-out`, `egm-implementation-readiness`, `egm-inventive-catalyst`, ADRs, threat modeling, and every Mandatory Deep scope. |

### `high` Effort Exceptions

Use `opus` with `high` only in these cases, and only after the user confirms it for that task:

1. Irreversible or destructive migrations on existing data.
2. An `opus` / `medium` subagent already failed a well-specified task. Rule 2 requires stopping to ask the user; `high` is one of the options to offer.

Ordinary RLS, Auth, and permission changes stay at `medium`. The reviewer floor (Rule 3) compares tiers, not effort levels.

## Project Agents

| Agent | Role | Defaults |
| :--- | :--- | :--- |
| [`area-implementer`](../../../.claude/agents/area-implementer.md) | Area Implementer | `sonnet` / `medium` |
| [`independent-reviewer`](../../../.claude/agents/independent-reviewer.md) | Independent Reviewer (read-only; Git inspection only) | `sonnet` / `medium` |

- The defaults are a safety net, not a substitute for explicit values: launch `area-implementer` with `opus` / `medium` for Mandatory Deep tasks, and `independent-reviewer` with `opus` / `medium` for Deep / Mandatory Deep changes (and `sonnet` / `medium` explicitly for Standard changes).
- `area-implementer` is guarded by a frontmatter `PreToolUse` hook (`matcher: "Bash|PowerShell|Edit|Write|MultiEdit|NotebookEdit|Read"`, [`hook-implementer-scope-guard.mjs`](../../../scripts/agent-audit/hook-implementer-scope-guard.mjs), `onFailure: block`) that denies reading or writing `.env`/`.env.*` (except `.env.example`), `supabase/signing_keys.json`, `supabase/.temp/**`, and `..` root escapes; denies editing approved docs (`docs/product/**`, `docs/requirements/**`, `docs/designs/**`, `docs/architecture/**`), `CLAUDE.md`, or `.claude/CLAUDE.md`; and denies Git/GitHub mutations (`git commit`, `push`, `switch`, `checkout`, `merge`, `rebase`, `reset`, `branch -d/-D/-m/-M`, `tag`, `gh pr|issue|project *`), failing closed (`exit 2`).
- The reviewer reads the diff itself: its `Bash` tool is restricted by a `PreToolUse` hook in its frontmatter ([`hook-reviewer-readonly-bash.mjs`](../../../scripts/agent-audit/hook-reviewer-readonly-bash.mjs)) to `git diff`, `git show`, `git status` and `git log` with allowlisted options; anything else is denied, and the hook fails closed (`onFailure: block`). The caller passes the task file and the check output, not the diff, and points to [REVIEW_RUBRIC.md](../../delivery/REVIEW_RUBRIC.md) instead of restating it.
- Frontmatter hooks run only after the workspace trust dialog is accepted for this folder; in an untrusted folder the hooks are skipped and tools fall back to ordinary permission prompts, so launch these agents only in a trusted workspace.
- A project `PreToolUse` hook on `Agent` ([`hook-agent-require-model.mjs`](../../../scripts/agent-audit/hook-agent-require-model.mjs), registered in `.claude/settings.json`) denies any non-`fork` `Agent` call without both a non-blank `model` and an explicit `effort` in `{"low", "medium", "high"}` (enforcing [MODEL_ROUTING.md](../MODEL_ROUTING.md) Rule 8 and blocking unapproved efforts such as `max`), and emits `permissionDecision: "ask"` when `model` is `opus` / `claude-opus*` with `effort: "high"` so the human confirms `high` Effort Exceptions. `subagent_type: "fork"` is exempt, and an unreadable payload fails open with a `stderr` warning.
- **Git permissions:** routine PR delivery commands (`git switch -c`, `git commit`, non-force `git push`, `gh pr create`) are no longer in `.claude/settings.json`'s `ask` list and run automatically for the orchestrator, while subagents remain blocked from Git mutations by their frontmatter hooks. The `deny` rules (`.env*` secrets except `.env.example`, `supabase/signing_keys.json`, `supabase/.temp/**`, force-push, `--no-verify`, `core.hooksPath=`) and `ask` rules (merge, `reset --hard`, `rebase`, `checkout`, `clean`, `restore`, branch/tag deletes) remain enforced.

## Task Size and Context Budget

Size thresholds ([DEFINITION_OF_READY.md](../../delivery/DEFINITION_OF_READY.md) item `11`), delegation limits, session caps, proactive isolation triggers, and the 15-line handoff micro-template are defined in [MODEL_ROUTING.md](../MODEL_ROUTING.md#task-size-and-context-budget). Claude Code-specific numbers and mappings:

- **Startup token cost (measured `2026-12-16`):** `34,010` tokens (`Explore`) and `47,723` tokens (`general-purpose`), backing the ~5-tool-call minimum delegation rule (never skip the mandatory `independent-reviewer`).
- **Context-window budget:** stop and hand off (or `/compact` when the next step relies on unsaved state) past `~60%` of the context window (`~120k` tokens, estimate), in addition to the 1 User Story / 4 tasks / 2 waves session cap.
- **Trigger mappings:** read-only scouting uses `Explore` at `haiku` / `medium`; check-runner loops use `haiku` / `medium`; round 2+ reviewer reuse continues the same `independent-reviewer` via `SendMessage` with only the fix delta and `Decisions already made`.

## Model Precedence and Traceability

- The `model` passed in the call overrides the agent definition, which overrides the parent session's model ([documentation](https://code.claude.com/docs/en/sub-agents)). Exception: `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` overrides both; do not set it.
- EGM agents declare no model, so omitting it makes them inherit one. Passing one works: a smoke test launching `egm-style` with `haiku` from an Opus session ran on Haiku (`VERIFIED`, `2026-12-16`).
- `scripts/agent-audit/delegation-report.mjs --claude-dir ~/.claude/projects/<project>` reads Claude Code subagent transcripts (`<session>/subagents/agent-*.jsonl`) and extracts metadata only: observed model (`message.model`), tokens, duration, agent type. Report `source=VERIFIED` only for a model read there, otherwise `model=unknown | source=UNAVAILABLE`. The per-entry `advisorModel` field is not the model used and is not counted.
- A project `SubagentStop` hook (`.claude/settings.json` -> [`hook-subagent-stop-log.mjs`](../../../scripts/agent-audit/hook-subagent-stop-log.mjs)) appends one metadata row per subagent (upserted by agent ID, because the hook can fire several times per subagent) in the Git-ignored `.dev/logs/delegations.md`, reusing the same parser: agent type, observed model, tokens (in/cache/out), duration, agent ID. It never writes prompt, response or tool content, always exits 0, and logs `model=unknown | source=UNAVAILABLE` when the subagent transcript is missing or unreadable. The orchestrator reads the last rows once per wave instead of reading transcripts; `delegation-report.mjs` remains for on-demand reports; write them to a different file (e.g. `.dev/logs/delegation-report.md`) because `--out` overwrites. The hook runs only in a trusted workspace; on `2026-12-18` it took effect in the running session without a restart, and a `haiku` smoke run logged one `VERIFIED` row.

## EGM Plugin (Claude Code)

- **Installed version:** `0.2.0` (commit `9e9b717`), user scope, in `~/.claude/plugins/cache/egm/egm/<version>/`. Requires Claude Code `2.1.271` or later. The skills, agents, and `resources/` folders referenced in [EGM_REFERENCE.md](../EGM_REFERENCE.md) live there.
- **Installation:** `claude plugin marketplace add google/elephant-goldfish-model`, then `claude plugin install egm@egm`.
- **Invocation:** `/egm:egm-<name>` (e.g., `/egm:egm-draft`, `/egm:egm-review`). The `egm` entry-point skill exists only in `0.2.0`.
- **Nesting:** coordination workers may spawn children via the `Agent` tool within runtime limits.

### Verified EGM Behaviour (`2026-12-16`)

Observed in one smoke test (`egm-synthesizer` spawning one `egm-comprehension` reviewer, desktop app, automatic permission mode):

- **Isolation:** the reviewer did not receive the parent conversation, the root `AGENTS.md`, or user-level instructions. It had only `Read`, `Grep`, `Glob`, and the hand-back tool.
- **Isolation limits:** after reading a file under `supabase/`, the reviewer received that area's `AGENTS.md` and `.claude/rules/supabase.md`, despite `omitClaudeMd: true`; the session Git status (branch and recent commit subjects) was also present. Area instruction files must therefore stay as free of unapproved proposals as the root file.
- **Coordinator context:** `egm-synthesizer` is not isolated: it receives the root and user-level instructions and the user's request. Do not treat its own judgement as a Goldfish review.
- **Model:** a reviewer spawned without an explicit model ran on the synthesizer's model, not the main session's. Keep passing a model explicitly.
- **Reports:** the `EGM artifact directory: .dev/docs` line in `AGENTS.md` was honoured by the synthesizer without repeating it in the task.
- **Persona paths:** persona files drop the `egm-` prefix (`agents/comprehension.md`; `egm-design` -> `agents/design_critic.md`). Do not include a guessed path in a reviewer task.
- **Plugin read access:** persona files were read without a prompt in this mode. In stricter modes, the user adds read-only rules for the plugin folders as described in the plugin's `docs/claude.md`.

Not verified: `/egm:*` slash invocation, the `egm-bootstrap-orchestrator`, multi-reviewer runs, and other permission modes.

## Adapter Layer

`.claude/skills/` (wrappers pointing to the canonical `.agents/skills/`), `.claude/rules/` (per-area pointers such as `api-client.md` -> `packages/api-client/README.md`, alongside `api.md`, `mobile.md`, and `supabase.md`), and `.claude/agents/` (`area-implementer`, `independent-reviewer`) are the Claude Code adapter layer and must not duplicate procedures or rules. A wrapper's `description` must match the canonical one. A wrapper may add a harness term mapping.
