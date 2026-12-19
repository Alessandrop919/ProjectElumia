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
  ADD_SUB_ISSUE_MUTATION,
  rewriteTrackingIssueLine,
  mapAreaLabels,
  parseCreateIssueMeta,
  upsertIssueDerivedTask,
  upsertStoryDerivedTask,
  parseCreateIssueArgs,
  createIssue,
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

test('mapAreaLabels maps workspace paths and short names and rejects unknown areas', () => {
  assert.deepEqual(mapAreaLabels('apps/mobile'), ['area:mobile']);
  assert.deepEqual(mapAreaLabels('packages/api-client'), ['area:api-client']);
  assert.deepEqual(mapAreaLabels('apps/api, supabase, docs, root'), [
    'area:api',
    'area:supabase',
    'area:docs',
    'area:root',
  ]);
  assert.deepEqual(mapAreaLabels('api, api-client, mobile, api'), [
    'area:api',
    'area:api-client',
    'area:mobile',
  ]);
  assert.throws(() => mapAreaLabels('unknown-pkg'), /unknown area/i);
  assert.throws(() => mapAreaLabels(''), /no area labels/i);
});

test('parseCreateIssueMeta extracts title, areas, parent story, and dependencies outside fences', () => {
  const taskSrc = [
    '```md',
    '# TASK-0000: Ignored',
    '- **Area / Workspace:** `docs`',
    '```',
    '# TASK-0099: Cross-shell issue helper',
    '',
    '- **ID:** `TASK-0099`',
    '- **Tracking Issue:** `pending`',
    '- **Parent User Story:** `US-0007` (`#70`)',
    '- **Status:** `Ready` <!-- Draft | Ready -->',
    '- **Area / Workspace:** `packages/api-client`',
    '- **Dependencies:** `TASK-0098`',
    '',
  ].join('\n');
  const tMeta = parseCreateIssueMeta(taskSrc, 'TASK-0099');
  assert.equal(tMeta.title, 'TASK-0099: Cross-shell issue helper');
  assert.deepEqual(tMeta.areaLabels, ['area:api-client']);
  assert.equal(tMeta.parentStoryId, 'US-0007');
  assert.equal(tMeta.parentIssue, 70);
  assert.equal(tMeta.dependencies, 'TASK-0098');
  assert.equal(tMeta.hasStatusLine, true);
  assert.equal(tMeta.hasTrackingLine, true);

  const storySrc = [
    '# US-0007: Story Title',
    '- **Tracking Issue:** `pending`',
    '- **Status:** `Draft`',
    '- **Impacted Areas:** `api, api-client, mobile` (`api`: note)',
  ].join('\n');
  const sMeta = parseCreateIssueMeta(storySrc, 'US-0007');
  assert.equal(sMeta.title, 'US-0007: Story Title');
  assert.deepEqual(sMeta.areaLabels, ['area:api', 'area:api-client', 'area:mobile']);
  assert.equal(sMeta.parentStoryId, null);
  assert.equal(sMeta.parentIssue, null);

  const multiBacktick = [
    '# TASK-0098: Multi span',
    '- **Area / Workspace:** `apps/mobile`, `apps/api`',
    '- **Dependencies:** `TASK-0096`, `TASK-0097`',
  ].join('\n');
  const mMeta = parseCreateIssueMeta(multiBacktick, 'TASK-0098');
  assert.deepEqual(mMeta.areaLabels, ['area:mobile', 'area:api']);
  assert.equal(mMeta.dependencies, 'TASK-0096, TASK-0097');
});

test('rewriteTrackingIssueLine backfills #N, ignores fences, preserves CRLF, and handles double spaces/blank', () => {
  const src = '```\r\n- **Tracking Issue:** `pending`\r\n```\r\n- **Tracking Issue:** `[#N | pending]` <!-- c -->\r\n';
  const out = rewriteTrackingIssueLine(src, 129);
  assert.equal(out.found, true);
  assert.equal(out.changed, true);
  assert.equal(out.text, '```\r\n- **Tracking Issue:** `pending`\r\n```\r\n- **Tracking Issue:** `#129` <!-- c -->\r\n');

  const doubleSpaced = '- **Tracking Issue:**  `pending`\n';
  assert.equal(rewriteTrackingIssueLine(doubleSpaced, 55).text, '- **Tracking Issue:** `#55`\n');
  assert.equal(parseTrackingIssue(rewriteTrackingIssueLine(doubleSpaced, 55).text), 55);

  const blank = '- **Tracking Issue:**   \n';
  const blankOut = rewriteTrackingIssueLine(blank, 56);
  assert.equal(blankOut.found, true);
  assert.equal(blankOut.text, '- **Tracking Issue:** `#56`\n');
  assert.equal(parseTrackingIssue(blankOut.text), 56);

  assert.equal(rewriteTrackingIssueLine('- **ID:** `X`\n', 1).found, false);
});

test('upsertIssueDerivedTask and upsertStoryDerivedTask are idempotent and update existing entries', () => {
  const issueBody = 'Summary\n\n## Derived Tasks\n\n- [ ] #10 — TASK-0010: Existing\n';
  const added = upsertIssueDerivedTask(issueBody, { id: 'TASK-0011', issue: 11, title: 'TASK-0011: New' });
  assert.equal(added.changed, true);
  assert.match(added.text, /- \[ \] #11 — TASK-0011: New/);
  assert.equal(upsertIssueDerivedTask(added.text, { id: 'TASK-0011', issue: 11, title: 'TASK-0011: New' }).changed, false);

  const story = '## Derived Tasks\n\n- [ ] TASK-0011 — New\n\n## Definition of Ready Checklist\n';
  const s1 = upsertStoryDerivedTask(story, { id: 'TASK-0011', issue: 11, taskFileName: 'TASK-0011-new.md' });
  assert.equal(s1.changed, true);
  assert.match(s1.text, /- \[ \] \[`TASK-0011`\]\(\.\.\/\.\.\/delivery\/tasks\/TASK-0011-new\.md\) \(`#11`\)/);
  assert.equal(upsertStoryDerivedTask(s1.text, { id: 'TASK-0011', issue: 11, taskFileName: 'TASK-0011-new.md' }).changed, false);

  // USER_STORY_TEMPLATE.md style: [`TASK-0099`: Title](...) or [TASK-0099: Title](...) must not produce nested links.
  const tmplStory = '## Derived Tasks\n\n- [ ] pending — [`TASK-0099`: Demo Title](../../delivery/tasks/TASK-0099-demo.md)\n';
  const s2 = upsertStoryDerivedTask(tmplStory, { id: 'TASK-0099', issue: 99, taskFileName: 'TASK-0099-demo.md' });
  assert.equal(s2.changed, true);
  assert.equal(
    s2.text,
    '## Derived Tasks\n\n- [ ] pending — [`TASK-0099`: Demo Title](../../delivery/tasks/TASK-0099-demo.md) (`#99`)\n',
  );
  assert.equal(upsertStoryDerivedTask(s2.text, { id: 'TASK-0099', issue: 99, taskFileName: 'TASK-0099-demo.md' }).changed, false);

  const plainLinkStory = '## Derived Tasks\n\n- [ ] [TASK-0099: Demo Title](../../delivery/tasks/TASK-0099-demo.md)\n';
  const s3 = upsertStoryDerivedTask(plainLinkStory, { id: 'TASK-0099', issue: 99, taskFileName: 'TASK-0099-demo.md' });
  assert.equal(s3.changed, true);
  assert.equal(
    s3.text,
    '## Derived Tasks\n\n- [ ] [TASK-0099: Demo Title](../../delivery/tasks/TASK-0099-demo.md) (`#99`)\n',
  );
});

test('parseCreateIssueArgs validates status, --summary, and --dry-run', () => {
  const parsed = parseCreateIssueArgs(['--dry-run', 'create-issue', 'TASK-0099', 'ready', '--summary', 'Smoke test']);
  assert.deepEqual(parsed, { id: 'TASK-0099', status: 'ready', summary: 'Smoke test', dryRun: true });
  assert.equal(parseCreateIssueArgs(['create-issue', 'US-0007', 'draft', '--summary=Init']).summary, 'Init');
  assert.throws(() => parseCreateIssueArgs(['create-issue', 'TASK-0099', 'done', '--summary', 'x']));
  assert.throws(() => parseCreateIssueArgs(['create-issue', 'TASK-0099', 'ready', '--summary', '   ']));
});

test('createIssue --dry-run makes zero gh calls and zero file writes, and duplicate guard errors cleanly', () => {
  const root = makeTree();
  try {
    const taskPath = join(root, 'docs', 'delivery', 'tasks', 'TASK-0099-mobile-demo.md');
    const storyPath = join(root, 'docs', 'requirements', 'user-stories', 'US-0007-demo.md');
    const taskContent = [
      '# TASK-0099: Demo task',
      '',
      '- **ID:** `TASK-0099`',
      '- **Tracking Issue:** `pending`',
      '- **Parent User Story:** `US-0007` (`#70`)',
      '- **Status:** `Draft`',
      '- **Area / Workspace:** `apps/mobile`',
      '- **Dependencies:** `none`',
      '',
    ].join('\n');
    const storyContent = '# US-0007: Demo story\n\n- **Tracking Issue:** `#70`\n\n## Derived Tasks\n\n- [ ] TASK-0099 — Demo task\n';
    writeFileSync(taskPath, taskContent);
    writeFileSync(storyPath, storyContent);

    const logs = [];
    const res = createIssue(root, 'TASK-0099', 'ready', {
      summary: 'One-line summary',
      dryRun: true,
      runGh: () => assert.fail('dry-run must not call gh'),
      log: (l) => logs.push(l),
    });
    assert.equal(res.dryRun, true);
    assert.deepEqual(res.labels, ['type:task', 'area:mobile', 'status:ready']);
    assert.equal(res.parentIssue, 70);
    assert.equal(readFileSync(taskPath, 'utf8'), taskContent);
    assert.equal(readFileSync(storyPath, 'utf8'), storyContent);
    assert.ok(logs.some((l) => /addSubIssue/.test(l)));

    // Duplicate guard refuses both dry-run and live runs when Tracking Issue is already numeric.
    writeFileSync(taskPath, taskContent.replace('`pending`', '`#120`'));
    for (const dryRun of [true, false]) {
      assert.throws(
        () =>
          createIssue(root, 'TASK-0099', 'ready', {
            summary: 'Duplicate check',
            dryRun,
            runGh: () => assert.fail('duplicate guard must fail before calling gh'),
            log: () => {},
          }),
        /already has Tracking Issue #120/,
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createIssue creates issue, backfills Tracking Issue, sets board status, links sub-issue via JSON stdin, and updates parent Derived Tasks', () => {
  const root = makeTree();
  try {
    const taskPath = join(root, 'docs', 'delivery', 'tasks', 'TASK-0099-api-demo.md');
    const storyPath = join(root, 'docs', 'requirements', 'user-stories', 'US-0007-demo.md');
    writeFileSync(
      storyPath,
      '# US-0007: Demo story\n\n- **Tracking Issue:** `#70`\n- **Status:** `Ready`\n- **Impacted Areas:** `api`\n\n## Derived Tasks\n\n- [ ] TASK-0099 — Demo API task\n',
    );
    writeFileSync(
      taskPath,
      [
        '# TASK-0099: Demo API task',
        '',
        '- **ID:** `TASK-0099`',
        '- **Tracking Issue:** `pending`',
        '- **Parent User Story:** `US-0007`',
        '- **Status:** `Draft`',
        '- **Area / Workspace:** `apps/api`',
        '- **Dependencies:** `TASK-0098`',
        '',
      ].join('\n'),
    );

    const calls = [];
    const runGh = (args, input) => {
      calls.push({ args, input });
      if (args[0] === 'issue' && args[1] === 'create') return 'https://github.com/Alessandrop919/ProjectElumia/issues/199';
      if (args[0] === 'project' && args[1] === 'item-add') return JSON.stringify({ id: 'PVTI_199' });
      if (args[0] === 'api' && args[1] === 'graphql' && args[2] === '-f' && args[3].includes('Status')) {
        return JSON.stringify({ data: { node: { field: { options: [{ id: 'OPT_READY', name: 'Ready' }] } } } });
      }
      if (args[0] === 'api' && args[1] === 'graphql' && args[2] === '-f') {
        return JSON.stringify({ data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_199' } } } });
      }
      if (args[0] === 'issue' && args[1] === 'view' && args[2] === '70' && args[4] === 'id') return JSON.stringify({ id: 'I_70' });
      if (args[0] === 'issue' && args[1] === 'view' && args[2] === '199' && args[4] === 'id') return JSON.stringify({ id: 'I_199' });
      if (args[0] === 'api' && args[1] === 'graphql' && args[2] === '--input') {
        return JSON.stringify({ data: { addSubIssue: { issue: { number: 70 }, subIssue: { number: 199 } } } });
      }
      if (args[0] === 'issue' && args[1] === 'view' && args[2] === '70' && args[4] === 'body') {
        return JSON.stringify({ body: 'Canonical: docs/requirements/user-stories/US-0007-demo.md\n\n## Derived Tasks\n' });
      }
      if (args[0] === 'issue' && args[1] === 'edit') return '';
      throw new Error(`unexpected gh call: ${args.join(' ')}`);
    };

    const summary = 'Add `foo` with "$quotes" & newline';
    const res = createIssue(root, 'TASK-0099', 'ready', { summary, dryRun: false, runGh, log: () => {} });
    assert.equal(res.issue, 199);
    assert.equal(res.parentIssue, 70);

    // Verify array arguments passed directly without shell interpolation.
    const createCall = calls.find((c) => c.args[0] === 'issue' && c.args[1] === 'create');
    assert.equal(createCall.args[createCall.args.indexOf('--label') + 1], 'type:task,area:api,status:ready');
    assert.ok(createCall.args[createCall.args.indexOf('--body') + 1].includes(summary));

    // Verify GraphQL addSubIssue received JSON via stdin (`input`).
    const subCall = calls.find((c) => c.args.includes('--input'));
    assert.deepEqual(JSON.parse(subCall.input), {
      query: ADD_SUB_ISSUE_MUTATION,
      variables: { p: 'I_70', c: 'I_199' },
    });

    // Verify parent issue edit & local file backfills.
    const editCall = calls.find((c) => c.args[0] === 'issue' && c.args[1] === 'edit');
    assert.match(editCall.args[editCall.args.indexOf('--body') + 1], /- \[ \] #199 — TASK-0099: Demo API task/);
    assert.match(readFileSync(taskPath, 'utf8'), /- \*\*Tracking Issue:\*\* `#199`/);
    assert.match(readFileSync(taskPath, 'utf8'), /- \*\*Status:\*\* `Ready`/);
    assert.match(
      readFileSync(storyPath, 'utf8'),
      /- \[ \] \[`TASK-0099`\]\(\.\.\/\.\.\/delivery\/tasks\/TASK-0099-api-demo\.md\) \(`#199`\)/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('createIssue creates a US-NNNN story issue without addSubIssue and refuses archived TASK-NNNN files', () => {
  const root = makeTree();
  try {
    const storyPath = join(root, 'docs', 'requirements', 'user-stories', 'US-0007-demo.md');
    writeFileSync(
      storyPath,
      [
        '# US-0007: Story Demo',
        '',
        '- **ID:** `US-0007`',
        '- **Tracking Issue:**  ',
        '- **Status:** `Draft`',
        '- **Impacted Areas:** `mobile, docs`',
        '',
      ].join('\n'),
    );

    const calls = [];
    const runGh = (args, input) => {
      calls.push({ args, input });
      if (args[0] === 'issue' && args[1] === 'create') return 'https://github.com/Alessandrop919/ProjectElumia/issues/200';
      if (args[0] === 'project' && args[1] === 'item-add') return JSON.stringify({ id: 'PVTI_200' });
      if (args[0] === 'api' && args[1] === 'graphql' && args[3].includes('Status')) {
        return JSON.stringify({ data: { node: { field: { options: [{ id: 'OPT_DRAFT', name: 'Draft' }] } } } });
      }
      if (args[0] === 'api' && args[1] === 'graphql') {
        return JSON.stringify({ data: { updateProjectV2ItemFieldValue: { projectV2Item: { id: 'PVTI_200' } } } });
      }
      throw new Error(`unexpected gh call: ${args.join(' ')}`);
    };

    const res = createIssue(root, 'US-0007', 'draft', { summary: 'Story summary', dryRun: false, runGh, log: () => {} });
    assert.equal(res.issue, 200);
    assert.equal(res.parentIssue, null);

    const createCall = calls.find((c) => c.args[0] === 'issue' && c.args[1] === 'create');
    assert.equal(createCall.args[createCall.args.indexOf('--label') + 1], 'type:story,area:mobile,area:docs,status:draft');
    assert.equal(
      createCall.args[createCall.args.indexOf('--body') + 1],
      'Canonical file: docs/requirements/user-stories/US-0007-demo.md\n\nSummary: Story summary\n\n## Derived Tasks\n',
    );
    assert.equal(calls.some((c) => c.args.includes('--input') || c.args[1] === 'edit'), false);
    assert.match(readFileSync(storyPath, 'utf8'), /- \*\*Tracking Issue:\*\* `#200`/);
    assert.match(readFileSync(storyPath, 'utf8'), /- \*\*Status:\*\* `Draft`/);

    // Archived task must be refused even with a stray file inside archive/.
    const archDir = join(root, 'docs', 'delivery', 'tasks', 'archive', 'misc');
    mkdirSync(archDir, { recursive: true });
    writeFileSync(join(root, 'docs', 'delivery', 'tasks', 'archive', 'README.md'), 'stray\n');
    writeFileSync(join(archDir, 'TASK-0050-archived.md'), '# TASK-0050: Old\n');
    for (const dryRun of [true, false]) {
      assert.throws(
        () =>
          createIssue(root, 'TASK-0050', 'ready', {
            summary: 'Should fail',
            dryRun,
            runGh: () => assert.fail('archived task must fail before calling gh'),
            log: () => {},
          }),
        /already archived at docs\/delivery\/tasks\/archive\/misc\/TASK-0050-archived\.md/,
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
