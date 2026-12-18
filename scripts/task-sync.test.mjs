import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  STATUSES,
  rewriteStatusLine,
  diffStatusLabels,
  parseTrackingIssue,
  rewriteArchiveLinks,
  findCanonicalFile,
  archiveTask,
} from './task-sync.mjs';

test('rewriteStatusLine replaces the Status value and keeps the trailing comment', () => {
  const src = '# T\n\n- **ID:** `TASK-1`\n- **Status:** `Ready` <!-- Draft | Ready -->\n- **Area:** `root`\n';
  const out = rewriteStatusLine(src, 'In Review');
  assert.equal(out.changed, true);
  assert.equal(out.previous, 'Ready');
  assert.equal(out.text, src.replace('`Ready`', '`In Review`'));
});

test('rewriteStatusLine ignores Status lines inside fenced code blocks', () => {
  const src = '```md\n- **Status:** `Draft`\n```\n\n~~~\n- **Status:** `Draft`\n~~~\n- **Status:** `Ready`\n';
  const out = rewriteStatusLine(src, 'Done');
  assert.equal(out.text, '```md\n- **Status:** `Draft`\n```\n\n~~~\n- **Status:** `Draft`\n~~~\n- **Status:** `Done`\n');
});

test('rewriteStatusLine returns unchanged/null when absent or only inside code', () => {
  const onlyFenced = '```\n- **Status:** `Draft`\n```\n';
  const out = rewriteStatusLine(onlyFenced, 'Done');
  assert.equal(out.found, false);
  assert.equal(out.text, onlyFenced);
  const same = rewriteStatusLine('- **Status:** `Done`\n', 'Done');
  assert.equal(same.found, true);
  assert.equal(same.changed, false);
});

test('rewriteStatusLine preserves CRLF line endings', () => {
  const out = rewriteStatusLine('a\r\n- **Status:** `Ready`\r\nb\r\n', 'Blocked');
  assert.equal(out.text, 'a\r\n- **Status:** `Blocked`\r\nb\r\n');
});

test('diffStatusLabels removes every status:* label and adds one, keeping others', () => {
  const d = diffStatusLabels(['type:task', 'status:ready', 'area:root', 'status:blocked', 'statuses:x'], 'in-review');
  assert.deepEqual(d.remove.sort(), ['status:blocked', 'status:ready']);
  assert.deepEqual(d.add, ['status:in-review']);
});

test('diffStatusLabels does not remove or re-add the target label if already present', () => {
  const d = diffStatusLabels(['type:task', 'status:done'], 'done');
  assert.deepEqual(d.remove, []);
  assert.deepEqual(d.add, []);
});

test('diffStatusLabels rejects unknown status', () => {
  assert.throws(() => diffStatusLabels([], 'finished'), /unknown status/i);
});

test('parseTrackingIssue extracts the issue number', () => {
  assert.equal(parseTrackingIssue('- **ID:** `X`\n- **Tracking Issue:** `#94`\n'), 94);
  assert.equal(parseTrackingIssue('- **Tracking Issue:** `#7` (extra)\n'), 7);
});

test('parseTrackingIssue returns null when missing or placeholder, and ignores code fences', () => {
  assert.equal(parseTrackingIssue('- **Tracking Issue:** `TBD`\n'), null);
  assert.equal(parseTrackingIssue('nothing'), null);
  assert.equal(parseTrackingIssue('```\n- **Tracking Issue:** `#5`\n```\n'), null);
});

test('rewriteArchiveLinks adds two directory levels to parent-relative links', () => {
  const src = '[a](../x.md) [b](../../y.md#h) [c](../../../z/w.md) [d](../a/../b.md "t")';
  assert.equal(
    rewriteArchiveLinks(src),
    '[a](../../../x.md) [b](../../../../y.md#h) [c](../../../../../z/w.md) [d](../../../a/../b.md "t")',
  );
});

test('rewriteArchiveLinks leaves sibling, ./, anchor and absolute links untouched', () => {
  const src = '[a](TASK-0001-x.md) [b](./x.md) [c](#sec) [d](https://e.com/../x) [e](mailto:a@b.c) [f](/abs/x.md)';
  assert.equal(rewriteArchiveLinks(src), src);
});

test('rewriteArchiveLinks does not touch links inside fenced code blocks', () => {
  const src = '```\n[a](../x.md)\n```\n[b](../x.md)\n';
  assert.equal(rewriteArchiveLinks(src), '```\n[a](../x.md)\n```\n[b](../../../x.md)\n');
});

test('STATUSES maps every status to a label and board option', () => {
  assert.deepEqual(Object.keys(STATUSES), ['draft', 'ready', 'in-progress', 'in-review', 'blocked', 'done']);
  assert.equal(STATUSES['in-progress'].option, 'In Progress');
});

test('findCanonicalFile and archiveTask work on a temp tree (untracked => plain rename)', () => {
  const root = mkdtempSync(join(tmpdir(), 'task-sync-'));
  try {
    const tasks = join(root, 'docs', 'delivery', 'tasks');
    mkdirSync(tasks, { recursive: true });
    mkdirSync(join(root, 'docs', 'requirements', 'user-stories'), { recursive: true });
    writeFileSync(join(tasks, 'TASK-0099-root-demo.md'), '- **Status:** `Done`\n[a](../x.md) [s](TASK-0098-y.md)\n');
    assert.ok(findCanonicalFile(root, 'TASK-0099').endsWith('TASK-0099-root-demo.md'));
    assert.equal(findCanonicalFile(root, 'TASK-0001'), null);
    const res = archiveTask(root, 'TASK-0099', 'misc', { dryRun: false });
    assert.equal(res.method, 'rename');
    assert.equal(existsSync(join(tasks, 'TASK-0099-root-demo.md')), false);
    const moved = readFileSync(join(tasks, 'archive', 'misc', 'TASK-0099-root-demo.md'), 'utf8');
    assert.equal(moved, '- **Status:** `Done`\n[a](../../../x.md) [s](TASK-0098-y.md)\n');
    assert.throws(() => archiveTask(root, 'TASK-0099', 'bogus', { dryRun: true }), /US-NNNN|misc/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('archiveTask refuses to overwrite an existing archive target', () => {
  const root = mkdtempSync(join(tmpdir(), 'task-sync-'));
  try {
    const tasks = join(root, 'docs', 'delivery', 'tasks');
    const destDir = join(tasks, 'archive', 'misc');
    mkdirSync(destDir, { recursive: true });
    writeFileSync(join(tasks, 'TASK-0099-root-demo.md'), 'source\n');
    writeFileSync(join(destDir, 'TASK-0099-root-demo.md'), 'existing\n');
    for (const dryRun of [true, false]) {
      assert.throws(() => archiveTask(root, 'TASK-0099', 'misc', { dryRun }), /archive target exists/);
    }
    assert.equal(readFileSync(join(tasks, 'TASK-0099-root-demo.md'), 'utf8'), 'source\n');
    assert.equal(readFileSync(join(destDir, 'TASK-0099-root-demo.md'), 'utf8'), 'existing\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
