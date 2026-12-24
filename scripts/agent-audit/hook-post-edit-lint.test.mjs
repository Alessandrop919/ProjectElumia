import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(HERE, "hook-post-edit-lint.mjs");
const WIN = process.platform === "win32";
const RUFF = WIN ? path.join("Scripts", "ruff.exe") : path.join("bin", "ruff");
const REAL_RUFF = path.join(HERE, "..", "..", "apps", "api", ".venv", RUFF);

let tmp;
let fakeBinary;

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "post-edit-lint-"));
  // The fake ruff is node itself: `ruff check ...` with cwd=apps/api then runs apps/api/check.js.
  if (WIN) {
    fakeBinary = path.join(tmp, "node-copy.exe");
    fs.copyFileSync(process.execPath, fakeBinary);
  }
});

after(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function newDir() {
  return fs.mkdtempSync(path.join(tmp, "proj-"));
}

function writeFile(file, content = "") {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

/** Creates <checkout>/apps/api with a fake ruff that leaves a marker and reports an error. */
function fakeTree(checkout) {
  const api = path.join(checkout, "apps", "api");
  const marker = path.join(api, "ran.marker");
  const file = writeFile(path.join(api, "src", "mod.py"), "x = 1\n");
  writeFile(
    path.join(api, "check.js"),
    'require("fs").writeFileSync(__dirname + "/ran.marker", ""); console.log("fake-ruff-ran"); process.exit(1);\n',
  );
  const ruff = path.join(api, ".venv", RUFF);
  fs.mkdirSync(path.dirname(ruff), { recursive: true });
  if (WIN) fs.linkSync(fakeBinary, ruff);
  else fs.symlinkSync(process.execPath, ruff);
  return { api, file, marker };
}

function runRaw(stdin, projectDir) {
  const env = { ...process.env };
  delete env.CLAUDE_PROJECT_DIR;
  if (projectDir !== undefined) env.CLAUDE_PROJECT_DIR = projectDir;
  return spawnSync(process.execPath, [HOOK], { input: stdin, encoding: "utf8", env });
}

function run(filePath, projectDir) {
  return runRaw(JSON.stringify({ tool_name: "Edit", tool_input: { file_path: filePath } }), projectDir);
}

function assertSilent(result) {
  assert.equal(result.status, 0);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
}

function assertSkipped(result, tree) {
  assertSilent(result);
  assert.equal(fs.existsSync(tree.marker), false, "fake ruff must not run");
}

function assertRan(result, tree) {
  assert.equal(result.status, 2);
  assert.match(result.stderr, /^ruff:\nfake-ruff-ran/);
  assert.equal(fs.existsSync(tree.marker), true);
}

describe("hook-post-edit-lint: silent exits", () => {
  it("malformed JSON", () => {
    assertSilent(runRaw("{not json", newDir()));
  });

  it("missing file_path", () => {
    assertSilent(runRaw(JSON.stringify({ tool_input: {} }), newDir()));
    assertSilent(runRaw("{}", newDir()));
  });

  it("file outside apps/api", () => {
    const project = newDir();
    const tree = fakeTree(project);
    assertSkipped(run(writeFile(path.join(project, "apps", "mobile", "a.py")), project), tree);
  });

  it("non-Python file", () => {
    const project = newDir();
    const tree = fakeTree(project);
    assertSkipped(run(writeFile(path.join(tree.api, "README.md")), project), tree);
  });

  it("missing .venv", () => {
    const project = newDir();
    assertSilent(run(writeFile(path.join(project, "apps", "api", "a.py")), project));
  });

  it("missing or empty CLAUDE_PROJECT_DIR", () => {
    const tree = fakeTree(newDir());
    assertSkipped(run(tree.file, undefined), tree);
    assertSkipped(run(tree.file, ""), tree);
  });
});

describe("hook-post-edit-lint: only trusted checkouts run ruff", () => {
  it("runs inside CLAUDE_PROJECT_DIR (positive control)", () => {
    const project = newDir();
    const tree = fakeTree(project);
    assertRan(run(tree.file, project), tree);
  });

  it("runs inside a project worktree", () => {
    const project = newDir();
    const tree = fakeTree(path.join(project, ".claude", "worktrees", "some-name"));
    assertRan(run(tree.file, project), tree);
  });

  it("skips an outside tree that ships its own ruff", () => {
    const tree = fakeTree(newDir());
    assertSkipped(run(tree.file, newDir()), tree);
  });

  it("skips a tree reached through `..` segments", () => {
    const project = newDir();
    const tree = fakeTree(newDir());
    fakeTree(project);
    const sneaky = [project, "apps", "api", "..", "..", "..", path.relative(tmp, tree.file)].join(path.sep);
    assertSkipped(run(sneaky, project), tree);
  });

  it("skips other locations nested inside the project", () => {
    const project = newDir();
    for (const nested of [["vendor", "repo"], [".claude", "worktrees", "a", "b"], ["apps", "api", "vendor"]]) {
      const tree = fakeTree(path.join(project, ...nested));
      assertSkipped(run(tree.file, project), tree);
    }
  });

  it("skips a worktree entry that links outside the project", () => {
    const project = newDir();
    const outside = newDir();
    const tree = fakeTree(outside);
    const link = path.join(project, ".claude", "worktrees", "linked");
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(outside, link, "junction");
    assertSkipped(run(path.join(link, "apps", "api", "src", "mod.py"), project), tree);
  });

  it("compares paths case-insensitively", { skip: !WIN && "win32 only" }, () => {
    const project = newDir();
    const tree = fakeTree(project);
    assertRan(run(tree.file.toUpperCase(), project.toLowerCase()), tree);
  });
});

const noRuff = !fs.existsSync(REAL_RUFF) && "apps/api/.venv has no ruff";

describe("hook-post-edit-lint: real ruff", { skip: noRuff }, () => {
  function lint(source) {
    const project = newDir();
    const api = path.join(project, "apps", "api");
    const ruff = path.join(api, ".venv", RUFF);
    fs.mkdirSync(path.dirname(ruff), { recursive: true });
    fs.copyFileSync(REAL_RUFF, ruff);
    return run(writeFile(path.join(api, "src", "mod.py"), source), project);
  }

  it("reports a failing file with exit 2 and at most 15 lines", () => {
    const result = lint(Array.from({ length: 30 }, (_, i) => `print(missing_${i})\n`).join(""));
    assert.equal(result.status, 2);
    assert.match(result.stderr, /^ruff:\n.*F821/);
    assert.equal(result.stderr.split("\n").length, 16);
  });

  it("stays silent on a clean file and on an unused import", () => {
    assertSilent(lint("x = 1\n"));
    assertSilent(lint("import os\n"));
  });
});
