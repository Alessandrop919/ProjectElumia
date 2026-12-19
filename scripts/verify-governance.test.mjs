import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  checkActiveTasks,
  checkDocsIndex,
  checkForbiddenFiles,
  checkMarkdownLinks,
  checkSkillWrappers,
  verifyGovernance,
} from './verify-governance.mjs';

function withFixture(setupFn, runFn) {
  const root = mkdtempSync(join(tmpdir(), 'verify-gov-'));
  try {
    setupFn(root);
    return runFn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function writeRel(root, relPath, content) {
  const full = join(root, relPath);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function seedCleanFixture(root) {
  writeRel(root, 'AGENTS.md', '# Root Rules\n\nSee [INDEX](docs/INDEX.md) and [README](README.md).\n');
  writeRel(root, 'README.md', '# Project\n\nSee [AGENTS](AGENTS.md).\n');
  writeRel(root, 'apps/api/README.md', '# API\n\nSee [Root README](../../README.md).\n');
  writeRel(
    root,
    'docs/INDEX.md',
    [
      '# Index',
      '',
      '- [README](../README.md)',
      '- [API README](../apps/api/README.md)',
      '- [Workflow](delivery/AGENT_WORKFLOW.md)',
      '- [Task Template](templates/TASK_TEMPLATE.md)',
      '',
    ].join('\n'),
  );
  writeRel(root, 'docs/delivery/AGENT_WORKFLOW.md', '# Workflow\n\nSee [AGENTS](../../AGENTS.md).\n');
  writeRel(
    root,
    'docs/templates/TASK_TEMPLATE.md',
    [
      '# TASK-NNNN: Template',
      '',
      '<!-- Relative links in this template are authored for its destination folder: docs/delivery/tasks/ -->',
      '',
      'Follow [AGENT_WORKFLOW.md](../AGENT_WORKFLOW.md).',
      '',
    ].join('\n'),
  );
  writeRel(
    root,
    'docs/delivery/tasks/TASK-0090-sample.md',
    [
      '# TASK-0090: Sample Task',
      '',
      '- **ID:** `TASK-0090`',
      '- **Tracking Issue:** `#132`',
      '- **Status:** `In Progress`',
      '- **Area / Workspace:** `root`',
      '- **Size estimate:** `3 files / ~190 lines`',
      '',
      'See [Workflow](../AGENT_WORKFLOW.md).',
      '',
    ].join('\n'),
  );
  writeRel(
    root,
    '.agents/skills/github-task-planner/SKILL.md',
    [
      '---',
      'name: github-task-planner',
      'description: >-',
      '  Decompose approved stories into atomic tasks',
      '  mirrored to GitHub Issues.',
      '---',
      '',
      '# Planner',
      '',
      'See [Workflow](../../../docs/delivery/AGENT_WORKFLOW.md).',
      '',
    ].join('\n'),
  );
  writeRel(
    root,
    '.claude/skills/github-task-planner/SKILL.md',
    [
      '---',
      'name: github-task-planner',
      'description: >-',
      '  Decompose approved stories into atomic tasks',
      '  mirrored to GitHub Issues.',
      '---',
      '',
      'Read [SKILL.md](../../../.agents/skills/github-task-planner/SKILL.md).',
      '',
    ].join('\n'),
  );
}

test('verifyGovernance passes on a clean fixture', () => {
  withFixture(seedCleanFixture, (root) => {
    const res = verifyGovernance(root);
    assert.equal(res.ok, true, JSON.stringify(res.violations, null, 2));
    assert.deepEqual(res.violations, []);
  });
});

test('checkDocsIndex detects missing permanent docs/ file and missing tracked README.md, ignoring tasks/', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(root, 'docs/operations/NEW_GUIDE.md', '# Guide\n');
    writeRel(root, 'packages/api-client/README.md', '# Client\n');
    writeRel(root, 'docs/delivery/tasks/archive/misc/TASK-0001-done.md', '# Archived\n');

    const violations = checkDocsIndex(root);
    const messages = violations.map((v) => v.message);
    assert.equal(violations.length, 2, JSON.stringify(violations));
    assert.ok(messages.some((m) => m.includes('docs/operations/NEW_GUIDE.md')));
    assert.ok(messages.some((m) => m.includes('packages/api-client/README.md')));
  });
});

test('checkMarkdownLinks flags broken relative links while ignoring fenced code blocks, inline code, and external URLs', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'AGENTS.md',
      [
        '# Root Rules',
        '',
        'External [example](https://example.com/docs) and anchor [top](#root-rules).',
        'Inline code `[ignored](does/not/exist.md)` is not a live link.',
        '',
        '```md',
        '[fenced-ignored](also/missing.md)',
        '```',
        '',
        '~~~markdown',
        '[tilde-ignored](still/missing.md)',
        '~~~',
        '',
        'Broken link on line 14: [missing](docs/MISSING.md#section).',
        '',
      ].join('\n'),
    );

    const violations = checkMarkdownLinks(root);
    assert.equal(violations.length, 1, JSON.stringify(violations));
    assert.equal(violations[0].file, 'AGENTS.md');
    assert.equal(violations[0].line, 14);
    assert.match(violations[0].message, /docs\/MISSING\.md#section/);
  });
});

test('checkMarkdownLinks resolves docs/templates/*.md links from declared destination folder', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'docs/templates/ADR_TEMPLATE.md',
      [
        '# ADR-NNNN: Title',
        '',
        '<!-- Relative links in this template are authored for its destination folder: docs/architecture/adr/ -->',
        '',
        'Valid from destination: [AGENTS.md](../../../AGENTS.md).',
        'Wrong depth (authored from docs/templates/ by mistake): [AGENTS.md](../../AGENTS.md).',
        '',
      ].join('\n'),
    );

    const violations = checkMarkdownLinks(root);
    assert.equal(violations.length, 1, JSON.stringify(violations));
    assert.equal(violations[0].file, 'docs/templates/ADR_TEMPLATE.md');
    assert.equal(violations[0].line, 6);
  });
});

test('checkMarkdownLinks enforces links across all active tasks (including Status: Done) and archived tasks', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0094-active-broken.md',
      [
        '# TASK-0094: Active Broken Link',
        '',
        '- **ID:** `TASK-0094`',
        '- **Tracking Issue:** `#140`',
        '- **Status:** `Ready`',
        '- **Area / Workspace:** `docs`',
        '- **Size estimate:** `1 file / ~20 lines`',
        '',
        'Broken link: [missing](../designs/missing.md).',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0050-done-broken.md',
      [
        '# TASK-0050: Done Task Broken Link',
        '',
        '- **ID:** `TASK-0050`',
        '- **Tracking Issue:** `#83`',
        '- **Status:** `Done`',
        '- **Area / Workspace:** `supabase`',
        '',
        'Broken link: [typo](../designs/missing.md).',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/archive/US-0001/TASK-0001-archived-broken.md',
      [
        '# TASK-0001: Archived Broken Link',
        '',
        '- **Status:** `Done`',
        '',
        'Archived broken link: [missing](../../../../designs/missing.md).',
        '',
      ].join('\n'),
    );

    const violations = checkMarkdownLinks(root);
    assert.equal(violations.length, 3, JSON.stringify(violations));
    assert.ok(violations.some((v) => v.file === 'docs/delivery/tasks/TASK-0094-active-broken.md' && v.line === 9));
    assert.ok(violations.some((v) => v.file === 'docs/delivery/tasks/TASK-0050-done-broken.md' && v.line === 8));
    assert.ok(
      violations.some(
        (v) => v.file === 'docs/delivery/tasks/archive/US-0001/TASK-0001-archived-broken.md' && v.line === 5,
      ),
    );
  });
});

test('checkForbiddenFiles fails on CLAUDE.md, CLAUDE.local.md, .claude/CLAUDE.md, package-lock.json, yarn.lock and ignores node_modules/.git', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(root, 'CLAUDE.md', '# forbidden\n');
    writeRel(root, 'CLAUDE.local.md', '# forbidden\n');
    writeRel(root, '.claude/CLAUDE.md', '# forbidden\n');
    writeRel(root, 'package-lock.json', '{}');
    writeRel(root, 'apps/mobile/yarn.lock', '');
    writeRel(root, 'node_modules/pkg/package-lock.json', '{}');
    writeRel(root, '.git/CLAUDE.md', '# ignored\n');

    const violations = checkForbiddenFiles(root);
    const files = violations.map((v) => v.file).sort();
    assert.deepEqual(files, [
      '.claude/CLAUDE.md',
      'CLAUDE.local.md',
      'CLAUDE.md',
      'apps/mobile/yarn.lock',
      'package-lock.json',
    ]);
  });
});

test('checkActiveTasks enforces DoR item 11 size limits (N <= 5, M <= 300) and required headers, ignoring archive/', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0091-too-many-files.md',
      [
        '# TASK-0091: Over File Limit',
        '',
        '- **ID:** `TASK-0091`',
        '- **Tracking Issue:** `#133`',
        '- **Status:** `Ready`',
        '- **Area / Workspace:** `root`',
        '- **Size estimate:** `6 files / ~200 lines`',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0092-too-many-lines.md',
      [
        '# TASK-0092: Over Line Limit',
        '',
        '- **ID:** `TASK-0092`',
        '- **Tracking Issue:** `#134`',
        '- **Status:** `Ready`',
        '- **Area / Workspace:** `docs`',
        '- **Size estimate:** `3 files / ~350 lines`',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0093-missing-headers.md',
      ['# TASK-0093: Missing Headers', '', '- **ID:** `TASK-0093`', '- **Status:** `Ready`', ''].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/archive/misc/TASK-0002-huge-archived.md',
      [
        '# TASK-0002: Archived',
        '',
        '- **ID:** `TASK-0002`',
        '- **Size estimate:** `12 files / ~900 lines`',
        '',
      ].join('\n'),
    );

    const violations = checkActiveTasks(root);
    assert.ok(violations.some((v) => v.file.endsWith('TASK-0091-too-many-files.md') && v.line === 7));
    assert.ok(violations.some((v) => v.file.endsWith('TASK-0092-too-many-lines.md') && v.line === 7));
    const missingFor93 = violations.filter((v) => v.file.endsWith('TASK-0093-missing-headers.md'));
    assert.equal(missingFor93.length, 3, JSON.stringify(missingFor93));
    assert.ok(!violations.some((v) => v.file.includes('archive/')));
  });
});

test('checkSkillWrappers detects mismatched description between .claude/skills and .agents/skills', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      '.claude/skills/github-task-planner/SKILL.md',
      [
        '---',
        'name: github-task-planner',
        'description: Stale wrapper description that drifted from canonical skill.',
        '---',
        '',
        'Read [SKILL.md](../../../.agents/skills/github-task-planner/SKILL.md).',
        '',
      ].join('\n'),
    );

    const violations = checkSkillWrappers(root);
    assert.equal(violations.length, 1, JSON.stringify(violations));
    assert.equal(violations[0].file, '.claude/skills/github-task-planner/SKILL.md');
    assert.equal(violations[0].line, 3);
  });
});

test('checkForbiddenFiles detects symlinked CLAUDE.md without recursing into directory symlinks', (t) => {
  withFixture(seedCleanFixture, (root) => {
    try {
      symlinkSync(join(root, 'AGENTS.md'), join(root, 'CLAUDE.md'), 'file');
      symlinkSync(root, join(root, 'loop-link'), 'dir');
    } catch (err) {
      if (err && (err.code === 'EPERM' || err.code === 'ENOTSUP')) {
        try {
          const junctionTarget = join(root, 'node_modules', 'junction-target');
          mkdirSync(junctionTarget, { recursive: true });
          symlinkSync(junctionTarget, join(root, 'CLAUDE.md'), 'junction');
          symlinkSync(root, join(root, 'loop-link'), 'junction');
        } catch (fallbackErr) {
          if (fallbackErr && (fallbackErr.code === 'EPERM' || fallbackErr.code === 'ENOTSUP')) {
            t.skip(`symlink creation requires elevated privileges on this host (${fallbackErr.code})`);
            return;
          }
          throw fallbackErr;
        }
      } else {
        throw err;
      }
    }

    const violations = checkForbiddenFiles(root);
    assert.equal(violations.length, 1, JSON.stringify(violations));
    assert.equal(violations[0].file, 'CLAUDE.md');
  });
});

test('checkMarkdownLinks and checkDocsIndex reject backslash, Windows drive-letter, and wrong-case relative links', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'AGENTS.md',
      [
        '# Root Rules',
        '',
        'Backslash path: [index](docs\\INDEX.md).',
        'Windows drive path: [drive](c:/dev/ProjectElumia/README.md).',
        'Wrong case file: [wrong-case](docs/index.md).',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/INDEX.md',
      [
        '# Index',
        '',
        '- [README](..\\README.md)',
        '- [API README](../apps/api/readme.md)',
        '- [Workflow](delivery/AGENT_WORKFLOW.md)',
        '- [Task Template](templates/TASK_TEMPLATE.md)',
        '',
      ].join('\n'),
    );

    const linkViolations = checkMarkdownLinks(root);
    const agentsViolations = linkViolations.filter((v) => v.file === 'AGENTS.md');
    assert.equal(agentsViolations.length, 3, JSON.stringify(agentsViolations));
    assert.deepEqual(
      agentsViolations.map((v) => v.line),
      [3, 4, 5],
    );

    const indexViolations = checkDocsIndex(root);
    const missingFromIndex = indexViolations.map((v) => v.message);
    assert.ok(missingFromIndex.some((m) => m.includes('"README.md"')));
    assert.ok(missingFromIndex.some((m) => m.includes('"apps/api/README.md"')));
  });
});

test('forEachLineOutsideFences does not let `<!--` inside inline code or fenced blocks swallow subsequent broken links', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'AGENTS.md',
      [
        '# Root Rules',
        '',
        'Inline code mentioning `<!--` must not open a comment.',
        'Broken link after inline code: [broken-1](docs/MISSING_ONE.md).',
        '',
        '```html',
        '<!-- unclosed HTML comment token inside fenced block',
        '```',
        '',
        'Broken link after fenced block: [broken-2](docs/MISSING_TWO.md).',
        '<!--',
        'Real multi-line HTML comment wrapping [ignored](docs/MISSING_THREE.md)',
        '-->',
        '',
      ].join('\n'),
    );

    const violations = checkMarkdownLinks(root);
    assert.equal(violations.length, 2, JSON.stringify(violations));
    assert.equal(violations[0].file, 'AGENTS.md');
    assert.equal(violations[0].line, 4);
    assert.equal(violations[1].file, 'AGENTS.md');
    assert.equal(violations[1].line, 10);
  });
});

test('checkActiveTasks accepts exact DoR item 11 upper bound (5 files / ~300 lines), rejects 5 files / ~301 lines, and enforces single-space headers', () => {
  withFixture(seedCleanFixture, (root) => {
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0095-exact-limit.md',
      [
        '# TASK-0095: Exact Upper Bound',
        '',
        '- **ID:** `TASK-0095`',
        '- **Tracking Issue:** `#135`',
        '- **Status:** `Ready`',
        '- **Area / Workspace:** `root`',
        '- **Size estimate:** `5 files / ~300 lines`',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0096-one-over-lines.md',
      [
        '# TASK-0096: One Line Over Limit',
        '',
        '- **ID:** `TASK-0096`',
        '- **Tracking Issue:** `#136`',
        '- **Status:** `Ready`',
        '- **Area / Workspace:** `root`',
        '- **Size estimate:** `5 files / ~301 lines`',
        '',
      ].join('\n'),
    );
    writeRel(
      root,
      'docs/delivery/tasks/TASK-0097-double-space-headers.md',
      [
        '# TASK-0097: Malformed Header Spacing',
        '',
        '- **ID:** `TASK-0097`',
        '- **Tracking Issue:**  `#137`',
        '- **Status:**  `Ready`',
        '- **Area / Workspace:** `root`',
        '- **Size estimate:** `2 files / ~80 lines`',
        '',
      ].join('\n'),
    );

    const violations = checkActiveTasks(root);
    assert.ok(!violations.some((v) => v.file.endsWith('TASK-0095-exact-limit.md')), JSON.stringify(violations));
    assert.ok(violations.some((v) => v.file.endsWith('TASK-0096-one-over-lines.md') && v.line === 7));
    const spacingViolations = violations.filter((v) => v.file.endsWith('TASK-0097-double-space-headers.md'));
    assert.equal(spacingViolations.length, 2, JSON.stringify(spacingViolations));
    assert.deepEqual(
      spacingViolations.map((v) => v.line).sort((a, b) => a - b),
      [4, 5],
    );
  });
});
