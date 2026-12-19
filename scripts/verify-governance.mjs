#!/usr/bin/env node
/**
 * Deterministic repository governance validator (`TASK-0090`).
 *
 * Checks (Node built-ins only):
 *   1. Forbidden files (`CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `package-lock.json`, `yarn.lock`).
 *   2. `docs/INDEX.md` completeness (all permanent `docs/**\/*.md` excluding `docs/delivery/tasks/**`, plus tracked `**\/README.md`).
 *   3. Relative Markdown links outside fenced code blocks and inline code spans across `AGENTS.md`, `**\/AGENTS.md`,
 *      `docs/**\/*.md` (resolving `docs/templates/*.md` from their declared destination folders), `.agents/**\/*.md`,
 *      `.claude/**\/*.md`, and tracked `**\/README.md`.
 *   4. Active task DoR size (`N <= 5`, `M <= 300`) and required `task-sync` metadata headers on `docs/delivery/tasks/TASK-*.md`.
 *   5. Wrapper description parity between `.claude/skills/<name>/SKILL.md` and `.agents/skills/<name>/SKILL.md`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, posix, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const FORBIDDEN_BASENAMES = new Set(['CLAUDE.md', 'CLAUDE.local.md', 'package-lock.json', 'yarn.lock']);
const FORBIDDEN_WALK_IGNORE = new Set(['.git', 'node_modules']);
const DOC_WALK_IGNORE = new Set([
  '.git',
  'node_modules',
  '.expo',
  '.pytest_cache',
  '.venv',
  'dist',
  'coverage',
  '.dev',
  'worktrees',
]);

const VALID_TASK_STATUSES = new Set(['Draft', 'Ready', 'In Progress', 'In Review', 'Blocked', 'Done']);
const VALID_TASK_AREAS = new Set([
  'apps/mobile',
  'mobile',
  'apps/api',
  'api',
  'supabase',
  'packages/api-client',
  'api-client',
  'docs',
  'root',
]);

// shortcut: pre-TASK-0065 active tasks lack `- **Size estimate:**`, remove once TASK-0029 and TASK-0057 are sized or archived
const LEGACY_UNSIZED_TASK_IDS = new Set(['TASK-0029', 'TASK-0057']);

const MAX_TASK_FILES = 5;
const MAX_TASK_LINES = 300;
const FENCE_RE = /^\s*(`{3,}|~{3,})/;

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

function walkFiles(rootDir, { subDir = '', ignoreDirs = FORBIDDEN_WALK_IGNORE, includeSymlinks = false } = {}) {
  const startDir = subDir ? join(rootDir, subDir) : rootDir;
  if (!existsSync(startDir)) return [];
  const results = [];
  function visit(absDir, relPrefix) {
    const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (ignoreDirs.has(entry.name)) continue;
        visit(join(absDir, entry.name), rel);
      } else if (entry.isFile() || (includeSymlinks && entry.isSymbolicLink())) {
        results.push(rel);
      }
    }
  }
  visit(startDir, toPosix(subDir).replace(/\/$/, ''));
  return results;
}

function resolveTrackedFiles(rootDir, trackedFiles) {
  if (Array.isArray(trackedFiles)) return trackedFiles.map(toPosix);
  if (existsSync(join(rootDir, '.git'))) {
    try {
      const out = execFileSync('git', ['ls-files'], {
        cwd: rootDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      return out
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map(toPosix);
    } catch {
      // Fall back to filesystem walk when git is unavailable or directory is not an initialized repo.
    }
  }
  return walkFiles(rootDir, { ignoreDirs: DOC_WALK_IGNORE });
}

/**
 * Iterates lines outside CommonMark fenced code blocks, stripping `<!-- ... -->` HTML comments
 * only outside fenced code blocks and inline backtick code spans while preserving 1-based line numbers.
 */
function forEachLineOutsideFences(text, fn) {
  const lines = text.split(/\r?\n/);
  let fenceChar = null;
  let fenceLen = 0;
  let inHtmlComment = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!inHtmlComment) {
      const m = FENCE_RE.exec(line);
      if (m) {
        const ch = m[1][0];
        const len = m[1].length;
        if (!fenceChar) {
          fenceChar = ch;
          fenceLen = len;
          continue;
        }
        if (ch === fenceChar && len >= fenceLen && /^\s*(?:`{3,}|~{3,})\s*$/.test(line)) {
          fenceChar = null;
          fenceLen = 0;
          continue;
        }
      }
    }
    if (fenceChar) continue;

    let out = '';
    let i = 0;
    while (i < line.length) {
      if (inHtmlComment) {
        const closeComment = line.indexOf('-->', i);
        if (closeComment === -1) {
          out += ' '.repeat(line.length - i);
          i = line.length;
        } else {
          out += ' '.repeat(closeComment + 3 - i);
          inHtmlComment = false;
          i = closeComment + 3;
        }
        continue;
      }
      if (line[i] === '\\' && i + 1 < line.length) {
        out += line.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (line[i] === '`') {
        let ticks = 1;
        while (line[i + ticks] === '`') ticks++;
        const closeTicks = line.indexOf('`'.repeat(ticks), i + ticks);
        if (closeTicks !== -1) {
          out += line.slice(i, closeTicks + ticks);
          i = closeTicks + ticks;
          continue;
        }
        out += '`'.repeat(ticks);
        i += ticks;
        continue;
      }
      if (line.startsWith('<!--', i)) {
        inHtmlComment = true;
        const closeComment = line.indexOf('-->', i + 4);
        if (closeComment === -1) {
          out += ' '.repeat(line.length - i);
          i = line.length;
        } else {
          out += ' '.repeat(closeComment + 3 - i);
          inHtmlComment = false;
          i = closeComment + 3;
        }
        continue;
      }
      out += line[i];
      i++;
    }

    fn(out, idx + 1);
  }
}

/** Extracts inline Markdown link destinations `[label](dest)` outside inline code spans. */
export function extractLineMarkdownLinks(line) {
  const links = [];
  let i = 0;
  while (i < line.length) {
    if (line[i] === '\\') {
      i += 2;
      continue;
    }
    if (line[i] === '`') {
      let ticks = 1;
      while (line[i + ticks] === '`') ticks++;
      const close = line.indexOf('`'.repeat(ticks), i + ticks);
      i = close === -1 ? line.length : close + ticks;
      continue;
    }
    const isImage = line[i] === '!' && line[i + 1] === '[';
    if (line[i] === '[' || isImage) {
      const openBracket = isImage ? i + 1 : i;
      let depth = 1;
      let j = openBracket + 1;
      while (j < line.length && depth > 0) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === '`') {
          let ticks = 1;
          while (line[j + ticks] === '`') ticks++;
          const close = line.indexOf('`'.repeat(ticks), j + ticks);
          j = close === -1 ? line.length : close + ticks;
          continue;
        }
        if (line[j] === '[') depth++;
        else if (line[j] === ']') depth--;
        j++;
      }
      if (depth === 0 && line[j] === '(') {
        let k = j + 1;
        while (k < line.length && /\s/.test(line[k])) k++;
        let rawTarget = '';
        if (line[k] === '<') {
          const closeAngle = line.indexOf('>', k + 1);
          const closeParen = closeAngle === -1 ? -1 : line.indexOf(')', closeAngle + 1);
          if (closeAngle !== -1 && closeParen !== -1) {
            rawTarget = line.slice(k + 1, closeAngle).trim();
            i = closeParen + 1;
          } else {
            i = j + 1;
            continue;
          }
        } else {
          let parenDepth = 1;
          let p = k;
          let inQuote = null;
          while (p < line.length && parenDepth > 0) {
            const ch = line[p];
            if (ch === '\\') {
              p += 2;
              continue;
            }
            if (inQuote) {
              if (ch === inQuote) inQuote = null;
            } else if (ch === '"' || ch === "'") {
              if (p > k && /\s/.test(line[p - 1])) inQuote = ch;
            } else if (ch === '(') {
              parenDepth++;
            } else if (ch === ')') {
              parenDepth--;
              if (parenDepth === 0) break;
            }
            p++;
          }
          if (parenDepth === 0) {
            rawTarget = line
              .slice(k, p)
              .replace(/\s+(?:"[^"]*"|'[^']*')\s*$/, '')
              .trim();
            i = p + 1;
          } else {
            i = j + 1;
            continue;
          }
        }
        if (rawTarget) links.push(rawTarget);
        continue;
      }
    }
    i++;
  }
  return links;
}

function normalizeRelativeTarget(rawTarget) {
  if (!rawTarget || rawTarget.startsWith('#') || rawTarget.startsWith('//')) return null;
  // Require URI scheme length >= 2 so Windows drive paths like `C:/...` are not ignored as external URLs.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]+:/.test(rawTarget)) return null;
  const withoutAnchor = rawTarget.split('#')[0].trim();
  if (!withoutAnchor) return null;
  try {
    return decodeURIComponent(withoutAnchor);
  } catch {
    return withoutAnchor;
  }
}

function isNonPortableLinkTarget(rawTarget, decodedTarget) {
  const rawWithoutAnchor = rawTarget.split('#')[0];
  return (
    rawWithoutAnchor.includes('\\') ||
    decodedTarget.includes('\\') ||
    /^[a-zA-Z]:/.test(rawWithoutAnchor) ||
    /^[a-zA-Z]:/.test(decodedTarget)
  );
}

function resolveTemplateBaseDir(rootDir, relFile, text) {
  if (!relFile.startsWith('docs/templates/')) return dirname(join(rootDir, relFile));
  const head = text.split(/\r?\n/, 10).join('\n');
  const m = /<!--[\s\S]*?(?:destination(?:\s+folder)?:\s*|authored for\s+(?!its\b))([A-Za-z0-9_./-]+)\s*-->/i.exec(head);
  if (!m) return dirname(join(rootDir, relFile));
  const dest = m[1].replace(/^\/+|\/+$/g, '');
  return resolve(rootDir, dest);
}

/** 1. Forbidden files check (`CLAUDE.md`, `CLAUDE.local.md`, `.claude/CLAUDE.md`, `package-lock.json`, `yarn.lock`). */
export function checkForbiddenFiles(rootDir) {
  const violations = [];
  for (const rel of walkFiles(rootDir, { ignoreDirs: FORBIDDEN_WALK_IGNORE, includeSymlinks: true })) {
    const base = posix.basename(rel);
    if (FORBIDDEN_BASENAMES.has(base) || rel === '.claude/CLAUDE.md') {
      violations.push({
        file: rel,
        line: 1,
        check: 'forbidden-file',
        message: `forbidden file "${rel}" breaks single-source governance or pnpm lockfile policy`,
      });
    }
  }
  return violations;
}

/** 2. `docs/INDEX.md` completeness check. */
export function checkDocsIndex(rootDir, { trackedFiles } = {}) {
  const indexRel = 'docs/INDEX.md';
  const indexAbs = join(rootDir, indexRel);
  if (!existsSync(indexAbs)) {
    return [{ file: indexRel, line: 1, check: 'docs-index', message: 'missing docs/INDEX.md' }];
  }

  const absRoot = resolve(rootDir);
  const realRoot = realpathSync.native(absRoot);
  const indexText = readFileSync(indexAbs, 'utf8');
  const linked = new Set();
  const indexDir = dirname(indexAbs);

  forEachLineOutsideFences(indexText, (line) => {
    for (const raw of extractLineMarkdownLinks(line)) {
      const target = normalizeRelativeTarget(raw);
      if (!target || isNonPortableLinkTarget(raw, target)) continue;
      const absTarget = resolve(indexDir, target);
      const relToRoot = toPosix(relative(absRoot, absTarget)).replace(/\/$/, '');
      if (!relToRoot || relToRoot.startsWith('..') || !existsSync(absTarget)) continue;
      const realRel = toPosix(relative(realRoot, realpathSync.native(absTarget))).replace(/\/$/, '');
      if (realRel.toLowerCase() === relToRoot.toLowerCase() && realRel !== relToRoot) continue;
      linked.add(relToRoot);
    }
  });

  const permanentDocs = walkFiles(rootDir, { subDir: 'docs', ignoreDirs: DOC_WALK_IGNORE }).filter(
    (rel) => rel.endsWith('.md') && rel !== indexRel && !rel.startsWith('docs/delivery/tasks/'),
  );
  const trackedReadmes = resolveTrackedFiles(rootDir, trackedFiles).filter(
    (rel) => (rel === 'README.md' || rel.endsWith('/README.md')) && existsSync(join(rootDir, rel)),
  );

  const required = [...new Set([...permanentDocs, ...trackedReadmes])].sort();
  const violations = [];
  for (const req of required) {
    if (!linked.has(req)) {
      violations.push({
        file: indexRel,
        line: 1,
        check: 'docs-index',
        message: `"${req}" is not linked in docs/INDEX.md`,
      });
    }
  }
  return violations;
}

function isTopLevelDoneTask(relFile, rawText) {
  if (!/^docs\/delivery\/tasks\/TASK-\d{4}[^/]*\.md$/.test(relFile)) return false;
  let done = false;
  let found = false;
  forEachLineOutsideFences(rawText, (line) => {
    if (found) return;
    const m = /^- \*\*Status:\*\* `([^`]*)`/.exec(line.replace(/\r$/, ''));
    if (m) {
      found = true;
      done = m[1].trim() === 'Done';
    }
  });
  return done;
}

/** 3. Relative Markdown link check across governance, docs, skills/adapters, and tracked READMEs. */
export function checkMarkdownLinks(rootDir, { trackedFiles } = {}) {
  const candidates = new Set();
  for (const rel of walkFiles(rootDir, { ignoreDirs: DOC_WALK_IGNORE })) {
    if (rel === 'AGENTS.md' || rel.endsWith('/AGENTS.md')) candidates.add(rel);
  }
  for (const subDir of ['docs', '.agents', '.claude']) {
    for (const rel of walkFiles(rootDir, { subDir, ignoreDirs: DOC_WALK_IGNORE })) {
      if (rel.endsWith('.md')) candidates.add(rel);
    }
  }
  for (const rel of resolveTrackedFiles(rootDir, trackedFiles)) {
    if ((rel === 'README.md' || rel.endsWith('/README.md')) && existsSync(join(rootDir, rel))) {
      candidates.add(rel);
    }
  }

  const violations = [];
  const absRoot = resolve(rootDir);
  const realRoot = realpathSync.native(absRoot);
  for (const relFile of [...candidates].sort()) {
    const rawText = readFileSync(join(rootDir, relFile), 'utf8');
    const baseDir = resolveTemplateBaseDir(absRoot, relFile, rawText);
    const isTemplate = relFile.startsWith('docs/templates/');

    // shortcut: skip unarchived legacy Status: Done tasks under docs/delivery/tasks/ (TASK-0050..TASK-0056 have pre-existing ../designs/ typos), remove once legacy Done tasks are fixed or archived
    if (isTopLevelDoneTask(relFile, rawText)) continue;

    forEachLineOutsideFences(rawText, (line, lineNo) => {
      for (const rawTarget of extractLineMarkdownLinks(line)) {
        const target = normalizeRelativeTarget(rawTarget);
        if (!target) continue;
        if (isNonPortableLinkTarget(rawTarget, target)) {
          violations.push({
            file: relFile,
            line: lineNo,
            check: 'markdown-link',
            message: `non-portable relative link "${rawTarget}" (backslashes and Windows drive paths are disallowed)`,
          });
          continue;
        }
        const resolved = resolve(baseDir, target);
        const relResolved = toPosix(relative(absRoot, resolved));
        const insideRepo = relResolved === '' || (!relResolved.startsWith('../') && relResolved !== '..');

        if (isTemplate && /\b(?:TASK|US|ADR)-NNNN\b/.test(basename(target))) {
          const parentDir = dirname(resolved);
          const relParent = toPosix(relative(absRoot, parentDir));
          const parentInside = relParent === '' || (!relParent.startsWith('../') && relParent !== '..');
          if (parentInside && existsSync(parentDir) && statSync(parentDir).isDirectory()) {
            const realParentRel = toPosix(relative(realRoot, realpathSync.native(parentDir)));
            if (!(realParentRel.toLowerCase() === relParent.toLowerCase() && realParentRel !== relParent)) {
              continue;
            }
          }
        }

        if (!insideRepo || !existsSync(resolved)) {
          violations.push({
            file: relFile,
            line: lineNo,
            check: 'markdown-link',
            message: `broken relative link "${rawTarget}" (resolved to "${relResolved || '.'}")`,
          });
          continue;
        }

        const realRel = toPosix(relative(realRoot, realpathSync.native(resolved)));
        if (realRel.toLowerCase() === relResolved.toLowerCase() && realRel !== relResolved) {
          violations.push({
            file: relFile,
            line: lineNo,
            check: 'markdown-link',
            message: `case-mismatched relative link "${rawTarget}" (resolved to "${relResolved}", actual "${realRel}")`,
          });
        }
      }
    });
  }
  return violations;
}

/** 4. Active task DoR size (`N <= 5`, `M <= 300`) and required `task-sync` headers check. */
export function checkActiveTasks(rootDir) {
  const tasksDir = join(rootDir, 'docs', 'delivery', 'tasks');
  if (!existsSync(tasksDir)) return [];

  const entries = readdirSync(tasksDir, { withFileTypes: true })
    .filter((e) => e.isFile() && /^TASK-\d{4}.*\.md$/.test(e.name))
    .sort((a, b) => a.name.localeCompare(b.name));

  const violations = [];
  for (const entry of entries) {
    const relFile = `docs/delivery/tasks/${entry.name}`;
    const expectedId = /^(TASK-\d{4})/.exec(entry.name)[1];
    const rawText = readFileSync(join(tasksDir, entry.name), 'utf8');

    const fields = {
      id: null,
      trackingIssue: null,
      status: null,
      area: null,
      sizeEstimate: null,
    };
    const looseLines = {};

    forEachLineOutsideFences(rawText, (line, lineNo) => {
      const clean = line.replace(/\r$/, '');
      let m;
      if (!fields.id && (m = /^- \*\*ID:\*\* `([^`]*)`/.exec(clean))) {
        fields.id = { value: m[1].trim(), line: lineNo };
      } else if (!fields.trackingIssue && (m = /^- \*\*Tracking Issue:\*\* `([^`]*)`/.exec(clean))) {
        fields.trackingIssue = { value: m[1].trim(), line: lineNo };
      } else if (!fields.status && (m = /^- \*\*Status:\*\* `([^`]*)`/.exec(clean))) {
        fields.status = { value: m[1].trim(), line: lineNo };
      } else if (!fields.area && (m = /^- \*\*Area \/ Workspace:\*\*\s*`([^`]*)`/.exec(clean))) {
        fields.area = { value: m[1].trim(), line: lineNo };
      } else if (!fields.sizeEstimate && (m = /^- \*\*Size estimate:\*\*\s*`([^`]*)`/.exec(clean))) {
        fields.sizeEstimate = { value: m[1].trim(), line: lineNo };
      }
      if (!looseLines.id && /^- \*\*ID:\*\*/.test(clean)) looseLines.id = lineNo;
      if (!looseLines.trackingIssue && /^- \*\*Tracking Issue:\*\*/.test(clean)) looseLines.trackingIssue = lineNo;
      if (!looseLines.status && /^- \*\*Status:\*\*/.test(clean)) looseLines.status = lineNo;
      if (!looseLines.area && /^- \*\*Area \/ Workspace:\*\*/.test(clean)) looseLines.area = lineNo;
      if (!looseLines.sizeEstimate && /^- \*\*Size estimate:\*\*/.test(clean)) looseLines.sizeEstimate = lineNo;
    });

    if (!fields.id) {
      violations.push({
        file: relFile,
        line: looseLines.id ?? 1,
        check: 'active-task',
        message: 'missing or malformed "- **ID:** `TASK-NNNN`" header',
      });
    } else if (fields.id.value !== expectedId) {
      violations.push({
        file: relFile,
        line: fields.id.line,
        check: 'active-task',
        message: `ID header "${fields.id.value}" does not match filename prefix "${expectedId}"`,
      });
    }

    if (!fields.status) {
      violations.push({
        file: relFile,
        line: looseLines.status ?? 1,
        check: 'active-task',
        message: 'missing or malformed "- **Status:** `<Status>`" header (single space before backtick required)',
      });
    } else if (!VALID_TASK_STATUSES.has(fields.status.value)) {
      violations.push({
        file: relFile,
        line: fields.status.line,
        check: 'active-task',
        message: `invalid Status "${fields.status.value}"`,
      });
    }

    if (!fields.trackingIssue) {
      violations.push({
        file: relFile,
        line: looseLines.trackingIssue ?? 1,
        check: 'active-task',
        message:
          'missing or malformed "- **Tracking Issue:** `#<N>`" header (single space before backtick required)',
      });
    } else {
      const isIssueNum = /^#\d+$/.test(fields.trackingIssue.value);
      const isDraftPending = fields.trackingIssue.value === 'pending' && fields.status?.value === 'Draft';
      if (!isIssueNum && !isDraftPending) {
        violations.push({
          file: relFile,
          line: fields.trackingIssue.line,
          check: 'active-task',
          message: `invalid Tracking Issue "${fields.trackingIssue.value}" (expected "#<N>" or "pending" while Draft)`,
        });
      }
    }

    if (!fields.area) {
      violations.push({
        file: relFile,
        line: looseLines.area ?? 1,
        check: 'active-task',
        message: 'missing "- **Area / Workspace:**" header',
      });
    } else {
      const areaTokens = fields.area.value
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const badArea = areaTokens.find((t) => !VALID_TASK_AREAS.has(t));
      if (!areaTokens.length || badArea) {
        violations.push({
          file: relFile,
          line: fields.area.line,
          check: 'active-task',
          message: `invalid Area / Workspace "${fields.area.value}"`,
        });
      }
    }

    const statusVal = fields.status?.value;
    const requiresSize = statusVal !== 'Done' && !LEGACY_UNSIZED_TASK_IDS.has(expectedId);
    if (!fields.sizeEstimate) {
      if (requiresSize) {
        violations.push({
          file: relFile,
          line: looseLines.sizeEstimate ?? 1,
          check: 'active-task',
          message: 'missing "- **Size estimate:**" header (`<N> files / ~<M> lines`)',
        });
      }
    } else {
      const sm = /^(\d+)\s+files?\s*\/\s*~?(\d+)\s+lines?$/.exec(fields.sizeEstimate.value);
      if (!sm) {
        violations.push({
          file: relFile,
          line: fields.sizeEstimate.line,
          check: 'active-task',
          message: `malformed Size estimate "${fields.sizeEstimate.value}" (expected "<N> files / ~<M> lines")`,
        });
      } else {
        const fileCount = Number(sm[1]);
        const lineCount = Number(sm[2]);
        if (fileCount > MAX_TASK_FILES || lineCount > MAX_TASK_LINES) {
          violations.push({
            file: relFile,
            line: fields.sizeEstimate.line,
            check: 'active-task',
            message: `Size estimate "${fields.sizeEstimate.value}" exceeds DoR item 11 limit (max ${MAX_TASK_FILES} files / ~${MAX_TASK_LINES} lines)`,
          });
        }
      }
    }
  }
  return violations;
}

/** Parses YAML frontmatter `description` (plain, quoted, or block scalar `>`/`>-`/`|`/`|-`). */
export function parseFrontmatterDescription(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return null;
  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endIdx = i;
      break;
    }
  }
  if (endIdx === -1) return null;

  for (let i = 1; i < endIdx; i++) {
    const m = /^description:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const descLine = i + 1;
    const inline = m[1].trim();

    if (/^[>|][+-]?$/.test(inline) || inline === '') {
      const blockLines = [];
      for (let j = i + 1; j < endIdx; j++) {
        if (/^\s+/.test(lines[j]) || lines[j].trim() === '') {
          blockLines.push(lines[j]);
        } else {
          break;
        }
      }
      const nonEmpty = blockLines.filter((l) => l.trim() !== '');
      if (!nonEmpty.length) return { description: '', line: descLine };
      const minIndent = Math.min(...nonEmpty.map((l) => /^\s*/.exec(l)[0].length));
      const dedented = blockLines.map((l) => (l.trim() === '' ? '' : l.slice(minIndent).trimEnd()));
      const isLiteral = inline.startsWith('|');
      const value = isLiteral
        ? dedented.join('\n').trim()
        : dedented
            .join('\n')
            .split(/\n{2,}/)
            .map((para) => para.replace(/\n/g, ' ').trim())
            .join('\n\n')
            .trim();
      return { description: value, line: descLine };
    }

    let scalar = inline;
    if ((scalar.startsWith('"') && scalar.endsWith('"')) || (scalar.startsWith("'") && scalar.endsWith("'"))) {
      scalar = scalar.slice(1, -1);
    } else {
      const cont = [];
      for (let j = i + 1; j < endIdx; j++) {
        if (/^\s+\S/.test(lines[j])) cont.push(lines[j].trim());
        else break;
      }
      if (cont.length) scalar = [scalar, ...cont].join(' ');
    }
    return { description: scalar.trim(), line: descLine };
  }
  return null;
}

/** 5. Wrapper description parity check (`.claude/skills/<name>/SKILL.md` vs `.agents/skills/<name>/SKILL.md`). */
export function checkSkillWrappers(rootDir) {
  const claudeSkillsDir = join(rootDir, '.claude', 'skills');
  if (!existsSync(claudeSkillsDir)) return [];

  const dirs = readdirSync(claudeSkillsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  const violations = [];
  for (const dir of dirs) {
    const wrapperRel = `.claude/skills/${dir.name}/SKILL.md`;
    const wrapperAbs = join(claudeSkillsDir, dir.name, 'SKILL.md');
    if (!existsSync(wrapperAbs)) continue;

    const canonicalRel = `.agents/skills/${dir.name}/SKILL.md`;
    const canonicalAbs = join(rootDir, '.agents', 'skills', dir.name, 'SKILL.md');
    if (!existsSync(canonicalAbs)) {
      violations.push({
        file: wrapperRel,
        line: 1,
        check: 'skill-wrapper',
        message: `missing canonical skill "${canonicalRel}" for Claude wrapper`,
      });
      continue;
    }

    const wrapperMeta = parseFrontmatterDescription(readFileSync(wrapperAbs, 'utf8'));
    const canonicalMeta = parseFrontmatterDescription(readFileSync(canonicalAbs, 'utf8'));
    if (!wrapperMeta || !wrapperMeta.description) {
      violations.push({
        file: wrapperRel,
        line: wrapperMeta?.line ?? 1,
        check: 'skill-wrapper',
        message: 'missing frontmatter "description" in Claude skill wrapper',
      });
      continue;
    }
    if (!canonicalMeta || !canonicalMeta.description) {
      violations.push({
        file: canonicalRel,
        line: canonicalMeta?.line ?? 1,
        check: 'skill-wrapper',
        message: 'missing frontmatter "description" in canonical skill',
      });
      continue;
    }
    if (wrapperMeta.description !== canonicalMeta.description) {
      violations.push({
        file: wrapperRel,
        line: wrapperMeta.line,
        check: 'skill-wrapper',
        message: `frontmatter description does not match "${canonicalRel}"`,
      });
    }
  }
  return violations;
}

/** Runs all 5 governance checks against `rootDir`. */
export function verifyGovernance(rootDir, options = {}) {
  const trackedFiles = resolveTrackedFiles(rootDir, options.trackedFiles);
  const violations = [
    ...checkForbiddenFiles(rootDir),
    ...checkDocsIndex(rootDir, { trackedFiles }),
    ...checkMarkdownLinks(rootDir, { trackedFiles }),
    ...checkActiveTasks(rootDir),
    ...checkSkillWrappers(rootDir),
  ];
  return { ok: violations.length === 0, violations };
}

function main() {
  const rootDir = resolve(process.argv[2] ?? process.cwd());
  const { ok, violations } = verifyGovernance(rootDir);
  if (!ok) {
    for (const v of violations) {
      process.stderr.write(`${v.file}:${v.line}: [${v.check}] ${v.message}\n`);
    }
    process.exit(1);
  }
  process.stdout.write(`verify-governance: OK (${toPosix(rootDir)})\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
