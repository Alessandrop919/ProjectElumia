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
  sweepTasks,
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

function makeTree() {
  const root = mkdtempSync(join(tmpdir(), 'task-sync-'));
  mkdirSync(join(root, 'docs', 'delivery', 'tasks'), { recursive: true });
  mkdirSync(join(root, 'docs', 'requirements', 'user-stories'), { recursive: true });
  return root;
}
const taskDoc = (id, status, issue, parent) =>
  `# ${id}\n\n- **ID:** \`${id}\`\n- **Tracking Issue:** \`#${issue}\`\n- **Parent User Story:** \`${parent}\`\n- **Status:** \`${status}\`\n`;

test('archiveTask rewrites Derived Tasks links in every story that links the task', () => {
  const root = makeTree();
  try {
    const tasks = join(root, 'docs', 'delivery', 'tasks');
    const stories = join(root, 'docs', 'requirements', 'user-stories');
    writeFileSync(join(tasks, 'TASK-0099-root-demo.md'), taskDoc('TASK-0099', 'Done', 5, 'US-0007'));
    const link = '[TASK-0099](../../delivery/tasks/TASK-0099-root-demo.md)';
    writeFileSync(join(stories, 'US-0007-a.md'), `## Derived Tasks\n\n- [ ] ${link} (\`#5\`)\n- [ ] [TASK-0098](../../delivery/tasks/TASK-0098-other.md)\n`);
    writeFileSync(join(stories, 'US-0008-b.md'), `- ${link}\n- [x](../../delivery/tasks/TASK-0099-root-demo.md#sec)\n\`\`\`\n${link}\n\`\`\`\n`);
    writeFileSync(join(stories, 'US-0009-c.md'), 'no links here\n');
    const res = archiveTask(root, 'TASK-0099', 'US-0007', { dryRun: false });
    const arch = '../../delivery/tasks/archive/US-0007/TASK-0099-root-demo.md';
    assert.equal(
      readFileSync(join(stories, 'US-0007-a.md'), 'utf8'),
      `## Derived Tasks\n\n- [ ] [TASK-0099](${arch}) (\`#5\`)\n- [ ] [TASK-0098](../../delivery/tasks/TASK-0098-other.md)\n`,
    );
    assert.equal(
      readFileSync(join(stories, 'US-0008-b.md'), 'utf8'),
      `- [TASK-0099](${arch})\n- [x](${arch}#sec)\n\`\`\`\n${link}\n\`\`\`\n`,
    );
    assert.equal(readFileSync(join(stories, 'US-0009-c.md'), 'utf8'), 'no links here\n');
    assert.equal(res.storiesUpdated.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('archiveTask with no linking stories updates none; dry-run edits no story', () => {
  const root = makeTree();
  try {
    const tasks = join(root, 'docs', 'delivery', 'tasks');
    const stories = join(root, 'docs', 'requirements', 'user-stories');
    writeFileSync(join(tasks, 'TASK-0099-root-demo.md'), taskDoc('TASK-0099', 'Done', 5, 'N/A'));
    const body = '[t](../../delivery/tasks/TASK-0099-root-demo.md)\n';
    writeFileSync(join(stories, 'US-0007-a.md'), body);
    const dry = archiveTask(root, 'TASK-0099', 'misc', { dryRun: true });
    assert.equal(readFileSync(join(stories, 'US-0007-a.md'), 'utf8'), body);
    assert.equal(dry.storiesUpdated.length, 1);
    rmSync(join(stories, 'US-0007-a.md'));
    assert.deepEqual(archiveTask(root, 'TASK-0099', 'misc', { dryRun: false }).storiesUpdated, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function sweepFixture() {
  const root = makeTree();
  const tasks = join(root, 'docs', 'delivery', 'tasks');
  writeFileSync(join(tasks, 'TASK-0001-closed-us.md'), taskDoc('TASK-0001', 'In Review', 11, 'US-0007'));
  writeFileSync(join(tasks, 'TASK-0002-closed-misc.md'), taskDoc('TASK-0002', 'In Review', 12, 'N/A'));
  writeFileSync(join(tasks, 'TASK-0003-open.md'), taskDoc('TASK-0003', 'In Review', 13, 'US-0007'));
  writeFileSync(join(tasks, 'TASK-0004-not-review.md'), taskDoc('TASK-0004', 'In Progress', 14, 'US-0007'));
  writeFileSync(
    join(root, 'docs', 'requirements', 'user-stories', 'US-0007-a.md'),
    '## Derived Tasks\n\n- [ ] [TASK-0001](../../delivery/tasks/TASK-0001-closed-us.md)\n',
  );
  const state = { 11: 'CLOSED', 12: 'CLOSED', 13: 'OPEN', 14: 'CLOSED' };
  const synced = [];
  const opts = (dryRun) => ({
    dryRun,
    issueState: (n) => state[n],
    syncDone: (id) => {
      synced.push(id);
      const f = findCanonicalFile(root, id);
      writeFileSync(f, readFileSync(f, 'utf8').replace('`In Review`', '`Done`'));
    },
    log: () => {},
  });
  return { root, tasks, synced, opts };
}

test('sweepTasks syncs done and archives closed In Review tasks, skipping open or other statuses', () => {
  const { root, tasks, synced, opts } = sweepFixture();
  try {
    const r = sweepTasks(root, opts(false));
    assert.deepEqual(r.swept.map((s) => [s.id, s.dirName]), [['TASK-0001', 'US-0007'], ['TASK-0002', 'misc']]);
    assert.deepEqual(synced, ['TASK-0001', 'TASK-0002']);
    assert.ok(existsSync(join(tasks, 'archive', 'US-0007', 'TASK-0001-closed-us.md')));
    assert.ok(existsSync(join(tasks, 'archive', 'misc', 'TASK-0002-closed-misc.md')));
    assert.ok(existsSync(join(tasks, 'TASK-0003-open.md')));
    assert.ok(existsSync(join(tasks, 'TASK-0004-not-review.md')));
    assert.match(
      readFileSync(join(root, 'docs', 'requirements', 'user-stories', 'US-0007-a.md'), 'utf8'),
      /archive\/US-0007\/TASK-0001-closed-us\.md/,
    );
    // US-0007 still lists only TASK-0001 as derived and it is Done: reported, not closed
    assert.deepEqual(r.storiesAllDone, ['US-0007']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sweepTasks --dry-run lists candidates and changes nothing', () => {
  const { root, tasks, synced, opts } = sweepFixture();
  try {
    const before = readFileSync(join(tasks, 'TASK-0001-closed-us.md'), 'utf8');
    const r = sweepTasks(root, opts(true));
    assert.equal(r.swept.length, 2);
    assert.deepEqual(synced, []);
    assert.equal(readFileSync(join(tasks, 'TASK-0001-closed-us.md'), 'utf8'), before);
    assert.equal(existsSync(join(tasks, 'archive')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sweepTasks with zero candidates returns an empty result', () => {
  const root = makeTree();
  try {
    writeFileSync(join(root, 'docs', 'delivery', 'tasks', 'TASK-0003-open.md'), taskDoc('TASK-0003', 'In Review', 13, 'N/A'));
    const r = sweepTasks(root, { dryRun: false, issueState: () => 'OPEN', syncDone: () => assert.fail('no sync'), log: () => {} });
    assert.deepEqual(r.swept, []);
    assert.deepEqual(r.storiesAllDone, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sweepTasks validates the archive target before syncing done', () => {
  const { root, tasks, synced, opts } = sweepFixture();
  try {
    mkdirSync(join(tasks, 'archive', 'US-0007'), { recursive: true });
    writeFileSync(join(tasks, 'archive', 'US-0007', 'TASK-0001-closed-us.md'), 'existing');
    const r = sweepTasks(root, opts(false));
    assert.deepEqual(r.failed.map((x) => x.id), ['TASK-0001']);
    assert.deepEqual(synced, ['TASK-0002']);
    assert.match(readFileSync(join(tasks, 'TASK-0001-closed-us.md'), 'utf8'), /`In Review`/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sweepTasks leaves a Done task with a CLOSED issue untouched (only In Review is swept)', () => {
  const root = makeTree();
  try {
    const tasks = join(root, 'docs', 'delivery', 'tasks');
    writeFileSync(join(tasks, 'TASK-0005-half.md'), taskDoc('TASK-0005', 'Done', 15, 'N/A'));
    const r = sweepTasks(root, { dryRun: false, issueState: () => 'CLOSED', syncDone: () => assert.fail('no sync'), log: () => {} });
    assert.deepEqual(r.swept, []);
    assert.ok(existsSync(join(tasks, 'TASK-0005-half.md')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sweepTasks continues after a per-task failure, logs it and reports it in failed', () => {
  const { root, opts } = sweepFixture();
  try {
    const lines = [];
    const o = opts(false);
    o.log = (l) => lines.push(l);
    o.issueState = (n) => {
      if (n === 11) throw new Error('gh boom\nsecond line');
      return n === 12 ? 'CLOSED' : 'OPEN';
    };
    const r = sweepTasks(root, o);
    assert.deepEqual(r.swept.map((s) => s.id), ['TASK-0002']);
    assert.deepEqual(r.failed.map((x) => x.id), ['TASK-0001']);
    assert.ok(lines.includes('task-sync: sweep skip TASK-0001: gh boom'));
    assert.ok(lines.some((l) => /sweep 1 task\(s\)/.test(l)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('sweepTasks does not report a story as all done while a derived task is still In Progress', () => {
  const { root, opts } = sweepFixture();
  try {
    writeFileSync(
      join(root, 'docs', 'requirements', 'user-stories', 'US-0007-a.md'),
      '## Derived Tasks\n\n- [ ] [TASK-0001](../../delivery/tasks/TASK-0001-closed-us.md)\n- [ ] [TASK-0004](../../delivery/tasks/TASK-0004-not-review.md)\n',
    );
    assert.deepEqual(sweepTasks(root, opts(false)).storiesAllDone, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
