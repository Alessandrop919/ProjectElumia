# TASK-0140: Root: Accept `git -C <own checkout>` in the Reviewer Guard

- **ID:** `TASK-0140`
- **Tracking Issue:** `#220`
- **Parent User Story:** `N/A (direct user request)`
- **Status:** `In Review` <!-- Draft | Ready | In Progress | In Review | Blocked | Done -->
- **Area / Workspace:** `root`
- **Dependencies:** `none`
- **Size estimate:** `1 files / ~12 lines`

## Technical Objective

23 of the 31 commands blocked for `independent-reviewer` were harmless `git -C <this checkout> ...` calls. Accept that prefix only when the path is the session's own checkout, then apply the existing allowlist to the rest.

The audit prototype below **must not be applied as is**: `git -C $(id>pwned)/.. diff` passes it, because `path.resolve` collapses the substitution to the root and the path is dropped before `SAFE_COMMAND` runs (reproduced on `2026-12-24`). Required on top of it: run the length and `SAFE_COMMAND` checks on the **whole original command** before stripping, and accept only an absolute path with no `..` segment.

```diff
diff --git a/scripts/agent-audit/hook-reviewer-readonly-bash.mjs b/scripts/agent-audit/hook-reviewer-readonly-bash.mjs
index 9d4f8af..f9b6181 100644
--- a/scripts/agent-audit/hook-reviewer-readonly-bash.mjs
+++ b/scripts/agent-audit/hook-reviewer-readonly-bash.mjs
@@ -141,6 +141,14 @@ export function checkCommand(command) {
   return null;
 }
 
+/** Drops a redundant `git -C <root>` when <root> is this session's own checkout. */
+function stripOwnRoot(command, roots) {
+  const match = typeof command === 'string' ? /^git -C (\S+) /.exec(command) : null;
+  if (!match) return command;
+  const same = (root) => root && path.relative(path.resolve(root), path.resolve(match[1])) === '';
+  return roots.some(same) ? `git ${command.slice(match[0].length)}` : command;
+}
+
 /** Pure decision for a PreToolUse payload: `{ decision: 'allow' | 'deny', reason }`. */
 export function decide(payload) {
   const deny = (why) => ({
@@ -154,7 +162,7 @@ export function decide(payload) {
   if (payload.tool_name !== 'Bash') return deny('only the Bash tool is guarded by this hook');
   const toolInput = payload.tool_input;
   if (!toolInput || typeof toolInput !== 'object') return deny('tool_input is missing');
-  const why = checkCommand(toolInput.command);
+  const why = checkCommand(stripOwnRoot(toolInput.command, [process.env.CLAUDE_PROJECT_DIR, payload.cwd]));
   if (why !== null) return deny(why);
   return { decision: 'allow', reason: 'Read-only Git inspection allowed by independent-reviewer hook.' };
 }
```

## File Scope

- **Files to read before starting:** `scripts/agent-audit/hook-reviewer-readonly-bash.mjs`, `scripts/agent-audit/hook-reviewer-readonly-bash.test.mjs`
- **Files to create / modify:** `scripts/agent-audit/hook-reviewer-readonly-bash.mjs`, `scripts/agent-audit/hook-reviewer-readonly-bash.test.mjs`
- **Files NOT to touch:** `.claude/agents/independent-reviewer.md` (its "no global Git options" advice still avoids useless attempts), the other hooks

## Execution Plan

1. Add tests. Allowed: `git -C <root> diff --stat` with `<root>` equal to `CLAUDE_PROJECT_DIR` or to the payload `cwd`, including a trailing slash and, on Windows only, a different drive-letter case.
2. Add denied tests: another directory, a subfolder, a parent, `git -C <root> push`, `git -C <root> -C <other> diff`, `git -C <root> diff && git push`, a missing `cwd` with no `CLAUDE_PROJECT_DIR`, a relative path, and paths that collapse to the root (`$(id)/..`, a backtick form, `;id/..`, `<root>/apps/..`).
3. Implement `stripOwnRoot` and call it from `decide`.

## Verification and Test Plan

- **Commands to run:** `node --test scripts/agent-audit/hook-reviewer-readonly-bash.test.mjs`, `node --test scripts/`.
- **Expected verification outcomes:** all cases pass on Windows and Linux (CI); existing denials are unchanged.

## Security and Data Impact

- **Data / Auth / Storage:** none. This is a security guard: route the independent review to `Deep`.
- **Dependencies introduced:** `none`

## Risks and Rollback

- **Known risks:** backslash paths and paths with spaces or quotes stay rejected because `SAFE_COMMAND` checks the original command; that is acceptable.
- **Rollback strategy:** revert the commit.

## Review

- [x] Independent review verdict: `PASS` (Deep, no bypass found; one suggested test added after review).
