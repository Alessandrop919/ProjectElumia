# TASK-0139: Root: Accept Quoted Heredoc Bodies in the Implementer Guard

- **ID:** `TASK-0139`
- **Tracking Issue:** `#219`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~50 lines`

## Technical Objective

`hook-implementer-scope-guard.mjs` tokenizes heredoc bodies as shell code. On `2026-12-24` it blocked 6 valid commands (2k-21k characters) in 6 of 17 implementer runs. Treat the body of a heredoc with a **quoted** delimiter as literal data, without allowing any Git/`gh` mutation that is denied today.

Use an allowlist, not a denylist of shells: the audit prototype skipped the body unless a known shell appeared, and at least 9 command forms denied today became allowed (reproduced on `2026-12-24`). Skip a body only when **all** of these hold; otherwise keep today's behavior:

- The tool is `Bash`, and the heredoc is at the top level, not inside `$(...)`, backticks, or quotes.
- The delimiter is fully quoted (`'EOF'` or `"EOF"`), and whitespace, a newline, or a redirect follows the closing quote.
- Nothing precedes the opening line in the whole command, so no group, loop, condition, or `exec` redirect can wrap the heredoc. Conditions apply to the logical line, after joining backslash-newlines.
- The opening line is exactly an optional `cd <path>` followed by `&&` or `;`, then **one** simple command named `cat`, `tee`, `python`, `python3`, or `node`. The interpreters accept only `-` as argument.
- That line has no pipe, `(`, `{`, comment, variable or path as command name, or trailing operator, and holds one heredoc.
- The closing delimiter exists as a whole line (after leading tabs only for `<<-`). Text after it is inspected as usual.

These rules cover the forms blocked by mistake in the audit: `cd <dir> && cat > f <<'EOF'`, `cat >> f <<'EOF'`, and `cd <dir> && python - <<'EOF'`.

## File Scope

- **Files to read before starting:** `scripts/agent-audit/hook-implementer-scope-guard.mjs` (lines 258-732), `scripts/agent-audit/hook-implementer-scope-guard.test.mjs`
- **Files to create / modify:** `scripts/agent-audit/hook-implementer-scope-guard.mjs`, `scripts/agent-audit/hook-implementer-scope-guard.test.mjs`
- **Files NOT to touch:** the other hooks in `scripts/agent-audit/`, `.claude/**`

## Execution Plan

1. Add allowed tests for the three forms above, with a body containing apostrophes, unbalanced backticks or parentheses, and the text `git commit`; also `<<"EOF"` and `<<-'EOF'`.
2. Add denied tests, each with `git push` where Bash would run it: `bash -c "$(cat <<'EOF'...)"`; `eval "$(cat <<'EOF'...)"`; `source /dev/stdin <<'EOF'`; `. /dev/stdin <<'EOF'`; `bash`, `env bash`, `"$SHELL"`, and `cmd` fed by a heredoc; `cat <<'EOF' | sh`; `cat <<'EOF' |` with `bash` after the closing delimiter; `(cat <<'EOF' ...) | bash` and the `{ ...; } | bash` form, both on one line and with the opener on its own earlier line; `while ...; do` / heredoc / `done | bash`; `if ...; then` / heredoc / `fi | bash`; an earlier `exec > >(bash)` line; an opening line split by a backslash-newline that hides a pipe; `<<'EOF'X` closed by `EOFX`; `((1<<'x'))` followed by `git push`; `<<EOF` with `$(git push)`; `git commit` on the opening line; `git push` after the closing delimiter; a missing closing delimiter.
3. Implement the tokenizer change and run the full `scripts/` suite.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-implementer-scope-guard.test.mjs`, `node --test scripts/`.
- **Expected verification outcomes:** every new and existing case passes, and no command in the existing `DENIED_COMMANDS` list becomes allowed.

## Security and Data Impact

- **Data / Auth / Storage:** none. This is a security guard: route the independent review to `Deep` and ask it to look for further bypasses.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** a new bypass. Interpreter code that spawns Git (`node`, `python`) and `xargs git` already pass today and stay out of scope.
- **Rollback strategy:** revert the commit; false positives return, protection does not weaken.

## Review

- [x] Independent review verdict: `PASS` (Deep, no findings; no further bypass found).
