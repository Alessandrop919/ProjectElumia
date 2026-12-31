import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCommand, checkFileAccess, decide } from "./hook-antigravity-guard.mjs";

const HOOK = fileURLToPath(new URL("./hook-antigravity-guard.mjs", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url)).replace(/[\\/]+$/, "");

const fileCall = (name, filePath, cwd = REPO_ROOT) => ({
  conversationId: "conv-test",
  cwd,
  toolCall: { name, args: { Path: filePath } },
});

const cmdCall = (commandLine, cwd = REPO_ROOT) => ({
  conversationId: "conv-test",
  cwd,
  toolCall: { name: "run_command", args: { CommandLine: commandLine } },
});

function runHook(stdin) {
  return spawnSync(process.execPath, [HOOK], { input: stdin, encoding: "utf8" });
}

describe("hook-antigravity-guard: file tools", () => {
  const deniedAll = [
    ".env",
    ".env.local",
    "apps/api/.env",
    "apps\\api\\.env.local",
    "apps/api/.env ",
    "apps/api/.env.",
    ".ENV.production",
    "./apps/api/../api/.env",
    "supabase/signing_keys.json",
    "supabase\\signing_keys.json",
    "supabase/signing_keys.json ",
    "supabase/.temp/x",
    "supabase\\.temp\\pooler-url",
    "supabase/.temp /x",
    "CLAUDE.md",
    "./CLAUDE.md",
    "CLAUDE.md.",
    "CLAUDE.local.md",
    ".claude/CLAUDE.md",
    ".claude\\CLAUDE.md",
    `${REPO_ROOT}/CLAUDE.md`,
    `${REPO_ROOT.replace(/\//g, "\\")}\\.env`,
    "../outside/.env",
    ".env::$DATA",
    "supabase/signing_keys.json::$DATA",
    "CLAUDE.md::$DATA",
  ];

  for (const filePath of deniedAll) {
    for (const tool of ["read_file", "write_file", "edit_file"]) {
      it(`${tool} denies ${JSON.stringify(filePath)}`, () => {
        const res = decide(fileCall(tool, filePath));
        assert.equal(res.decision, "deny");
        assert.ok(res.reason && res.reason.length > 0);
      });
    }
  }

  const protectedDocs = [
    "docs/product/PRODUCT_BRIEF.md",
    "docs/requirements/user-stories/US-0001.md",
    "docs/designs/DESIGN_SYSTEM.md",
    "docs\\designs\\DESIGN_SYSTEM.md",
    "docs/designs./DESIGN_SYSTEM.md",
    "docs/designs /DESIGN_SYSTEM.md",
    "docs/architecture/adr/ADR-0001.md",
    "apps/api/../../docs/designs/DESIGN_SYSTEM.md",
    `${REPO_ROOT}/docs/designs/DESIGN_SYSTEM.md`,
  ];

  for (const docPath of protectedDocs) {
    it(`read_file allows ${JSON.stringify(docPath)}`, () => {
      assert.equal(decide(fileCall("read_file", docPath)).decision, "allow");
    });

    for (const tool of ["write_file", "edit_file"]) {
      it(`${tool} requires force_ask for ${JSON.stringify(docPath)}`, () => {
        const res = decide(fileCall(tool, docPath));
        assert.equal(res.decision, "force_ask");
        assert.ok(res.reason && res.reason.length > 0);
      });
    }
  }

  const allowedAll = [
    ".env.example",
    ".env.example::$DATA",
    "apps/api/.env.example",
    "apps\\api\\.ENV.Example",
    "apps/api/src/api/main.py",
    "docs/delivery/tasks/TASK-0081-root-activate-antigravity-hooks-and-debounced-stop.md",
    "node_modules/.pnpm/pkg/CLAUDE.md",
  ];

  for (const filePath of allowedAll) {
    for (const tool of ["read_file", "write_file", "edit_file"]) {
      it(`${tool} allows ${JSON.stringify(filePath)}`, () => {
        assert.equal(decide(fileCall(tool, filePath)).decision, "allow");
      });
    }
  }

  it("resolves relative paths from .agents/ cwd while keeping repo root anchored", () => {
    const agentsCwd = path.join(REPO_ROOT, ".agents");
    assert.equal(checkFileAccess("write_file", "../docs/designs/DESIGN_SYSTEM.md", agentsCwd).decision, "force_ask");
    assert.equal(checkFileAccess("read_file", "../.env", agentsCwd).decision, "deny");
    assert.equal(checkFileAccess("read_file", "../CLAUDE.md", agentsCwd).decision, "deny");
    assert.equal(checkFileAccess("write_file", "../apps/api/src/api/main.py", agentsCwd).decision, "allow");
  });

  it("denies secret file even when placed inside docs/designs/", () => {
    assert.equal(decide(fileCall("write_file", "docs/designs/.env")).decision, "deny");
  });

  it("ignores relative payload.cwd such as '.' without overriding repo root", () => {
    assert.equal(checkFileAccess("read_file", "CLAUDE.md", ".").decision, "deny");
    assert.equal(checkFileAccess("write_file", "docs/designs/DESIGN_SYSTEM.md", ".").decision, "force_ask");
  });
});

describe("hook-antigravity-guard: run_command", () => {
  const deniedCmds = [
    "git push --force",
    "git push --force-with-lease origin feat/x",
    "git push -f origin feat/x",
    "git push -uf origin feat/x",
    "git push origin +main",
    "git push origin -- +HEAD:main",
    "git -C apps/api push -f",
    "git commit --no-verify -m \"ok\"",
    "git push --no-verify origin feat/x",
    "git commit -n -m \"ok\"",
    "git commit -an",
    "git commit -nm \"ok\"",
    "git -c core.hooksPath=/dev/null commit -m \"ok\"",
    "git -ccore.hooksPath=/dev/null status",
    "git config core.hooksPath /dev/null",
    "git config core.hooksPath=/dev/null",
    "git config set core.hooksPath /dev/null",
    "git config -f .git/config core.hooksPath /dev/null",
    "git config --type path core.hooksPath /dev/null",
    "git config --unset core.hooksPath",
    "git config unset core.hooksPath",
    "npx expo-doctor",
    "npx eas-cli build",
    "npx -y eas-cli@latest whoami",
    "npx -p eas-cli eas",
    "npx --package=expo-doctor expo-doctor",
    "npx -c \"git push --force\"",
    "npx --call \"git commit --no-verify -m ok\"",
    "npx --call=\"npx expo-doctor\"",
    "npx --shell bash -c \"git commit -n\"",
    "git reset --hard && git push --force",
    "echo $(git push --force)",
    "bash -c \"git commit -n\"",
    "pwsh -Command \"git push -f\"",
  ];

  for (const command of deniedCmds) {
    it(`denies ${JSON.stringify(command)}`, () => {
      const res = decide(cmdCall(command));
      assert.equal(res.decision, "deny");
      assert.ok(res.reason && res.reason.length > 0);
    });
  }

  const forceAskCmds = [
    "git reset --hard",
    "git reset --hard HEAD~1",
    "git -C . reset --hard",
    "git rebase origin/main",
    "git merge main",
    "git branch -d feat/x",
    "git branch -D feat/x",
    "git branch --delete feat/x",
    "pwsh -Command \"git rebase main\"",
    "npx -c\"git reset --hard\"",
  ];

  for (const command of forceAskCmds) {
    it(`requires force_ask for ${JSON.stringify(command)}`, () => {
      const res = decide(cmdCall(command));
      assert.equal(res.decision, "force_ask");
      assert.ok(res.reason && res.reason.length > 0);
    });
  }

  const allowedCmds = [
    "git status --short",
    "git diff --stat",
    "git push origin feat/x",
    "git push --no-force-with-lease origin feat/x",
    "git push -o +tag origin feat/x",
    "git commit -m \"ok\"",
    "git commit -am \"ok\"",
    "git commit -m \"--no-verify\"",
    "git commit -m \"-n\"",
    "git commit -mhello-n",
    "git config --get core.hooksPath",
    "git config -f .git/config --get core.hooksPath",
    "git reset --soft HEAD~1",
    "git reset HEAD apps/api/src/api/main.py",
    "git merge-base main HEAD",
    "git branch -a",
    "git branch --show-current",
    "gh pr view 123",
    "gh pr create --fill",
    "gh pr merge 123 --merge --delete-branch",
    "gh -R owner/repo pr merge 123",
    "npx --no-install jest",
    "npx --no-install expo-doctor",
    "npx --no-install eas-cli --version",
    "npx jest expo-doctor",
    "npx -c \"echo ok\"",
    "node --test scripts/agent-audit/",
    "echo \"git push --force\"",
  ];

  for (const command of allowedCmds) {
    it(`allows ${JSON.stringify(command)}`, () => {
      assert.equal(decide(cmdCall(command)).decision, "allow");
    });
  }

  it("handles POSIX backslash line continuation and backtick substitution", () => {
    assert.equal(checkCommand("git \\\npush --force", false).decision, "deny");
    assert.equal(checkCommand("echo `git reset --hard`", false).decision, "force_ask");
  });
});

describe("hook-antigravity-guard: CLI contract", () => {
  it("always exits 0 and emits strict protojson keys on allow, deny, and force_ask", () => {
    for (const [payload, expected] of [
      [fileCall("read_file", "apps/api/src/api/main.py"), "allow"],
      [fileCall("read_file", ".env"), "deny"],
      [fileCall("write_file", "docs/designs/DESIGN_SYSTEM.md"), "force_ask"],
      [cmdCall("git push --force"), "deny"],
      [cmdCall("git reset --hard"), "force_ask"],
      [cmdCall("npx --no-install jest"), "allow"],
    ]) {
      const res = runHook(JSON.stringify(payload));
      assert.equal(res.status, 0);
      const parsed = JSON.parse(res.stdout);
      assert.equal(parsed.decision, expected);
      for (const key of Object.keys(parsed)) {
        assert.ok(key === "decision" || key === "reason", `unexpected stdout key: ${key}`);
      }
      if (expected === "allow") {
        assert.deepEqual(parsed, { decision: "allow" });
      } else {
        assert.equal(typeof parsed.reason, "string");
        assert.ok(parsed.reason.length > 0);
      }
    }
  });

  it("fails open with valid allow JSON and exit 0 on malformed stdin", () => {
    const res = runHook("{not valid json");
    assert.equal(res.status, 0);
    assert.deepEqual(JSON.parse(res.stdout), { decision: "allow" });
  });
});
