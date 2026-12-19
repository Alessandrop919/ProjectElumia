#!/usr/bin/env node
/**
 * Task status sync and archiving.
 *
 * Usage:
 *   node scripts/task-sync.mjs <TASK-NNNN|US-NNNN> <draft|ready|in-progress|in-review|blocked|done> [--dry-run]
 *   node scripts/task-sync.mjs create-issue <TASK-NNNN|US-NNNN> <draft|ready|blocked> --summary "<one-line summary>" [--dry-run]
 *   node scripts/task-sync.mjs archive <TASK-NNNN> <US-NNNN|misc> [--dry-run]
 *   node scripts/task-sync.mjs sweep [--dry-run]
 *
 * Status sync updates, in one run: the `- **Status:**` line of the canonical
 * Markdown file, the `status:*` label on the mirrored Issue, the Project `Status`
 * field, and (on `done`) closes the Issue. Prints one summary line per run.
 *
 * --dry-run makes NO network calls and changes nothing: it reads only the local
 * Markdown file and prints the planned file edit and `gh` calls. IDs that need
 * the API (issue node id, project item id, option id) are shown as placeholders.
 *
 * archive moves the task file into docs/delivery/tasks/archive/<US-NNNN|misc>/
 * (`git mv` if the file is tracked, plain rename otherwise) and rewrites its
 * non-sibling relative links for the two extra directory levels, and rewrites links to
 * the task inside docs/requirements/user-stories/US-*.md (`Derived Tasks`) to the new path.
 *
 * sweep finds tasks whose Status is `In Review` and whose Tracking Issue is CLOSED (closed
 * by a merged PR's `Closes #N`), then runs the `done` sync and `archive` for each (into the parent
 * US-NNNN folder, or misc when the parent is N/A). It prints one line per task and a
 * count; a per-task failure is logged, skipped, and makes the run exit non-zero. Parent stories whose derived tasks are all Done are
 * reported, never auto-closed. --dry-run only reads Issue state and changes nothing.
 *
 * Uses the local `gh` authentication; no tokens are read or printed.
 * Not handled (shortcut: manual, upgrade when it hurts): reopening an Issue when
 * leaving `done`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PROJECT_ID = 'PVT_kwHOBdqvi84Bt-ji';
export const STATUS_FIELD_ID = 'PVTSSF_lAHOBdqvi84Bt-jizhsFRrE';
export const PROJECT_NUMBER = '1';
export const PROJECT_OWNER = 'Alessandrop919';

export const AREA_LABELS = {
  'apps/mobile': 'area:mobile',
  mobile: 'area:mobile',
  'apps/api': 'area:api',
  api: 'area:api',
  supabase: 'area:supabase',
  'packages/api-client': 'area:api-client',
  'api-client': 'area:api-client',
  docs: 'area:docs',
  root: 'area:root',
};

export const CREATE_STATUSES = ['draft', 'ready', 'blocked'];

export const STATUSES = {
  draft: { label: 'status:draft', option: 'Draft', display: 'Draft' },
  ready: { label: 'status:ready', option: 'Ready', display: 'Ready' },
  'in-progress': { label: 'status:in-progress', option: 'In Progress', display: 'In Progress' },
  'in-review': { label: 'status:in-review', option: 'In Review', display: 'In Review' },
  blocked: { label: 'status:blocked', option: 'Blocked', display: 'Blocked' },
  done: { label: 'status:done', option: 'Done', display: 'Done' },
};

const FENCE = /^\s*(```|~~~)/;

/** Applies `fn(line)` to every line outside fenced code blocks; returns the new lines. */
function mapOutsideFences(lines, fn) {
  let fence = null;
  return lines.map((line, i) => {
    const m = FENCE.exec(line);
    if (m) {
      if (!fence) fence = m[1];
      else if (m[1] === fence) fence = null;
      return line;
    }
    return fence ? line : fn(line, i);
  });
}

/** Rewrites the first `- **Status:** `X`` line outside code fences. */
export function rewriteStatusLine(text, displayStatus) {
  const lines = text.split('\n');
  let found = false;
  let previous = null;
  const out = mapOutsideFences(lines, (line) => {
    if (found) return line;
    const m = /^(- \*\*Status:\*\* `)([^`]*)(`)/.exec(line);
    if (!m) return line;
    found = true;
    previous = m[2];
    return m[1] + displayStatus + m[3] + line.slice(m[0].length);
  });
  const next = out.join('\n');
  return { text: next, found, previous, changed: found && next !== text };
}

/** Labels to remove (all `status:*`, except the target) and to add (the target, if absent). */
export function diffStatusLabels(currentLabels, status) {
  const target = STATUSES[status]?.label;
  if (!target) throw new Error(`unknown status "${status}"`);
  const remove = currentLabels.filter((l) => l.startsWith('status:') && l !== target);
  const add = currentLabels.includes(target) ? [] : [target];
  return { remove, add };
}

/** Parses `- **Tracking Issue:** `#94`` (outside code fences); null if absent or not numeric. */
export function parseTrackingIssue(text) {
  let n = null;
  mapOutsideFences(text.split('\n'), (line) => {
    if (n !== null) return line;
    const m = /^- \*\*Tracking Issue:\*\* `#(\d+)`/.exec(line);
    if (m) n = Number(m[1]);
    return line;
  });
  return n;
}

const TRACKING_LINE_RE = /^(- \*\*Tracking Issue:\*\*\s*)(`[^`]*`|[^ \r\n]*)/;

/** Rewrites the first `- **Tracking Issue:** ...` line outside code fences with `` `#N` ``. */
export function rewriteTrackingIssueLine(text, issueNumber) {
  const lines = text.split('\n');
  let found = false;
  let previous = null;
  const out = mapOutsideFences(lines, (line) => {
    if (found) return line;
    const m = TRACKING_LINE_RE.exec(line);
    if (!m) return line;
    found = true;
    previous = m[2].replace(/^`|`$/g, '');
    return `- **Tracking Issue:** \`#${issueNumber}\`${line.slice(m[0].length)}`;
  });
  const next = out.join('\n');
  return { text: next, found, previous, changed: found && next !== text };
}

/** Maps a comma-separated area string (`apps/mobile`, `packages/api-client`, etc.) to `area:*` labels. */
export function mapAreaLabels(raw) {
  const tokens = String(raw ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (!tokens.length) throw new Error('no area labels found');
  const mapped = tokens.map((t) => {
    const label = AREA_LABELS[t.toLowerCase()];
    if (!label) throw new Error(`unknown area "${t}"`);
    return label;
  });
  return [...new Set(mapped)];
}

/** Parses title, area labels, parent story (`US-NNNN` / `#M`), and dependencies outside code fences. */
export function parseCreateIssueMeta(text, id) {
  let title = null;
  let areaRaw = null;
  let parentStoryId = null;
  let parentIssue = null;
  let parentRaw = null;
  let dependencies = 'none';
  let hasStatusLine = false;
  let hasTrackingLine = false;

  mapOutsideFences(text.split('\n'), (line) => {
    const clean = line.replace(/\r$/, '');
    if (title === null) {
      const h1 = /^#\s+(.+)$/.exec(clean);
      if (h1) {
        const raw = h1[1].trim();
        title = raw.startsWith(`${id}:`) ? raw : `${id}: ${raw}`;
      }
    }
    if (areaRaw === null) {
      const area = /^- \*\*(?:Area \/ Workspace|Impacted Areas):\*\*\s*(.+)$/.exec(clean);
      if (area) {
        areaRaw = area[1]
          .replace(/<!--.*?-->/g, '')
          .replace(/\s*\([^)]*\)\s*$/, '')
          .replace(/`/g, '')
          .trim();
      }
    }
    if (parentRaw === null) {
      const parent = /^- \*\*Parent User Story:\*\*\s*(.+)$/.exec(clean);
      if (parent) {
        parentRaw = parent[1].trim();
        const us = /(US-\d{4})/.exec(parentRaw);
        if (us) parentStoryId = us[1];
        const iss = /#(\d+)/.exec(parentRaw);
        if (iss) parentIssue = Number(iss[1]);
      }
    }
    const deps = /^- \*\*Dependencies:\*\*\s*(.+)$/.exec(clean);
    if (deps) dependencies = deps[1].replace(/<!--.*?-->/g, '').replace(/`/g, '').trim() || 'none';
    if (/^- \*\*Status:\*\* `([^`]*)`/.test(clean)) hasStatusLine = true;
    if (TRACKING_LINE_RE.test(clean)) hasTrackingLine = true;
    return line;
  });

  if (!title) throw new Error(`no "# <Title>" heading in ${id}`);
  if (areaRaw === null) throw new Error(`no "- **Area / Workspace:**" or "- **Impacted Areas:**" line in ${id}`);
  const areaLabels = mapAreaLabels(areaRaw);
  return { title, areaLabels, parentStoryId, parentIssue, parentRaw, dependencies, hasStatusLine, hasTrackingLine };
}

/** Inserts or updates `- [ ] #<issue> — <title>` in a GitHub Parent Story Issue body's Derived Tasks list. */
export function upsertIssueDerivedTask(body, { id, issue, title }) {
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const entry = `- [ ] #${issue} — ${title}`;
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((l) => /^(?:##\s+Derived Tasks|Derived Tasks:)/.test(l.trim()));
  if (start === -1) {
    const trimmed = body.replace(/[\r\n]+$/, '');
    const next = `${trimmed}${trimmed ? eol + eol : ''}## Derived Tasks${eol}${eol}${entry}${eol}`;
    return { text: next, changed: next !== body };
  }
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const hasIssue = new RegExp(`#${issue}\\b`);
  const hasId = new RegExp(`\\b${id}\\b`);
  for (let i = start + 1; i < end; i++) {
    if (hasIssue.test(lines[i])) return { text: body, changed: false };
    if (hasId.test(lines[i])) {
      lines[i] = entry;
      return { text: lines.join(eol), changed: true };
    }
  }
  let insertAt = end;
  while (insertAt > start + 1 && lines[insertAt - 1].trim() === '') insertAt--;
  if (insertAt === start + 1 && !/^Derived Tasks:\s*-\s*\[/.test(lines[start])) {
    lines.splice(insertAt, 0, '', entry);
  } else {
    lines.splice(insertAt, 0, entry);
  }
  return { text: lines.join(eol), changed: true };
}

/** Ensures a local US-NNNN file's `## Derived Tasks` links `taskFileName` with `` (`#<issue>`) `` outside code fences. */
export function upsertStoryDerivedTask(storyText, { id, issue, taskFileName }) {
  const eol = storyText.includes('\r\n') ? '\r\n' : '\n';
  const lines = storyText.split(/\r?\n/);
  let inDerived = false;
  let fence = null;
  let start = -1;
  let end = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (m) {
      fence = !fence ? m[1] : m[1] === fence ? null : fence;
      continue;
    }
    if (fence) continue;
    if (!inDerived && /^## Derived Tasks\s*$/.test(lines[i])) {
      inDerived = true;
      start = i;
      continue;
    }
    if (inDerived && /^##\s+/.test(lines[i])) {
      end = i;
      break;
    }
  }
  if (start === -1) return { text: storyText, changed: false };

  const idRe = new RegExp(`\\b${id}\\b`);
  const issueRe = new RegExp(`#${issue}\\b`);
  fence = null;
  for (let i = start + 1; i < end; i++) {
    const m = FENCE.exec(lines[i]);
    if (m) {
      fence = !fence ? m[1] : m[1] === fence ? null : fence;
      continue;
    }
    if (fence || !idRe.test(lines[i])) continue;
    const esc = taskFileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const linkRe = new RegExp(`(\\[` + '`?' + id + '`?' + `(?::[^\\]]*)?\\]\\([^)]*${esc}[^)]*\\))`);
    const targetRe = new RegExp(`\\]\\([^)]*${esc}[^)]*\\)`);
    const hasLink = linkRe.test(lines[i]);
    const hasTarget = targetRe.test(lines[i]);
    const hasIssue = issueRe.test(lines[i]);
    if ((hasLink || hasTarget) && hasIssue) return { text: storyText, changed: false };
    if (hasLink && !hasIssue) {
      lines[i] = lines[i].replace(linkRe, `$1 (\`#${issue}\`)`);
      return { text: lines.join(eol), changed: true };
    }
    if (hasTarget) {
      lines[i] = `${lines[i]} (\`#${issue}\`)`;
      return { text: lines.join(eol), changed: true };
    }
    const replacement = `[\`${id}\`](../../delivery/tasks/${taskFileName})${hasIssue ? '' : ` (\`#${issue}\`)`}`;
    lines[i] = lines[i].replace(idRe, replacement);
    return { text: lines.join(eol), changed: true };
  }

  let insertAt = end;
  while (insertAt > start + 1 && lines[insertAt - 1].trim() === '') insertAt--;
  const entry = `- [ ] [\`${id}\`](../../delivery/tasks/${taskFileName}) (\`#${issue}\`)`;
  lines.splice(insertAt, 0, ...(insertAt === start + 1 ? ['', entry] : [entry]));
  return { text: lines.join(eol), changed: true };
}

function buildIssueBody(id, relPath, meta, summary) {
  if (id.startsWith('US-')) {
    return `Canonical file: ${relPath}\n\nSummary: ${summary}\n\n## Derived Tasks\n`;
  }
  return [
    `Canonical file: ${relPath}`,
    `Parent User Story: ${meta.parentRaw ?? 'N/A'}`,
    `Dependencies: ${meta.dependencies ?? 'none'}`,
    '',
    `Summary: ${summary}`,
    '',
  ].join('\n');
}

function findArchivedTaskFile(root, id) {
  const archive = join(root, 'docs', 'delivery', 'tasks', 'archive');
  if (!existsSync(archive)) return null;
  for (const d of readdirSync(archive, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const sub = join(archive, d.name);
    const hit = readdirSync(sub).find((f) => f.startsWith(`${id}-`) && f.endsWith('.md'));
    if (hit) return join(sub, hit);
  }
  return null;
}

/** Prepends two directory levels to links starting with `../` (outside code fences). */
export function rewriteArchiveLinks(text) {
  return mapOutsideFences(text.split('\n'), (line) =>
    line.replace(/\]\((\.\.\/)/g, (_m, p1) => `](../../${p1}`),
  ).join('\n');
}

export function findCanonicalFile(root, id) {
  const dir = id.startsWith('TASK-')
    ? join(root, 'docs', 'delivery', 'tasks')
    : join(root, 'docs', 'requirements', 'user-stories');
  if (!existsSync(dir)) return null;
  const hit = readdirSync(dir).find((f) => f.startsWith(`${id}-`) && f.endsWith('.md'));
  return hit ? join(dir, hit) : null;
}

function isTracked(root, file) {
  try {
    execFileSync('git', ['-C', root, 'ls-files', '--error-unmatch', '--', file], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const STORIES_DIR = ['docs', 'requirements', 'user-stories'];

/** Inserts `archive/<dirName>/` into link targets pointing at `delivery/tasks/<fileName>` (outside code fences). */
export function rewriteStoryLinks(text, fileName, dirName) {
  const esc = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(\\]\\([^)\\s]*delivery/tasks/)(${esc}(?=[#)\\s]))`, 'g');
  return mapOutsideFences(text.split('\n'), (line) =>
    line.replace(re, (_m, p1, p2) => `${p1}archive/${dirName}/${p2}`),
  ).join('\n');
}

export function archiveTask(root, taskId, dirName, { dryRun }) {
  if (!/^TASK-\d{4}$/.test(taskId)) throw new Error(`invalid task id "${taskId}"`);
  if (!/^US-\d{4}$/.test(dirName) && dirName !== 'misc') {
    throw new Error(`archive target must be US-NNNN or misc, got "${dirName}"`);
  }
  const src = findCanonicalFile(root, taskId);
  if (!src) throw new Error(`file for ${taskId} not found in docs/delivery/tasks/`);
  const destDir = join(root, 'docs', 'delivery', 'tasks', 'archive', dirName);
  const dest = join(destDir, basename(src));
  if (existsSync(dest)) throw new Error(`archive target exists: ${dest}`);
  const method = isTracked(root, src) ? 'git mv' : 'rename';
  if (!dryRun) {
    mkdirSync(destDir, { recursive: true });
    if (method === 'git mv') execFileSync('git', ['-C', root, 'mv', src, dest], { stdio: 'ignore' });
    else renameSync(src, dest);
    const body = readFileSync(dest, 'utf8');
    const next = rewriteArchiveLinks(body);
    if (next !== body) writeFileSync(dest, next);
  }
  const storiesUpdated = [];
  const storiesDir = join(root, ...STORIES_DIR);
  if (existsSync(storiesDir)) {
    for (const f of readdirSync(storiesDir).filter((n) => /^US-\d{4}-.*\.md$/.test(n))) {
      const file = join(storiesDir, f);
      const body = readFileSync(file, 'utf8');
      const next = rewriteStoryLinks(body, basename(src), dirName);
      if (next === body) continue;
      storiesUpdated.push(file);
      if (!dryRun) writeFileSync(file, next);
    }
  }
  return { src, dest, method, storiesUpdated, hasLinks: /\]\(\.\.\//.test(readFileSync(dryRun ? src : dest, 'utf8')) };
}

function gh(args, input) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    stdio: [input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
  }).trim();
}

function fmt(args) {
  return `gh ${args.map((a) => (/[\s{}"]/.test(a) ? JSON.stringify(a) : a)).join(' ')}`;
}

const ITEM_QUERY =
  'query($id:ID!){node(id:$id){... on Issue{projectItems(first:50){nodes{id project{id}}}}}}';
const OPTION_QUERY =
  'query($p:ID!){node(id:$p){... on ProjectV2{field(name:"Status"){... on ProjectV2SingleSelectField{id options{id name}}}}}}';
const SET_MUTATION =
  'mutation($p:ID!,$i:ID!,$f:ID!,$o:String!){updateProjectV2ItemFieldValue(input:{projectId:$p,itemId:$i,fieldId:$f,value:{singleSelectOptionId:$o}}){projectV2Item{id}}}';
export const ADD_SUB_ISSUE_MUTATION =
  'mutation($p:ID!,$c:ID!){addSubIssue(input:{issueId:$p,subIssueId:$c}){issue{number}subIssue{number}}}';

function fail(msg) {
  console.error(`task-sync: ${msg}`);
  process.exit(1);
}

function die(msg) {
  throw new Error(msg);
}

function syncStatus(root, id, status, dryRun) {
  const st = STATUSES[status];
  const file = findCanonicalFile(root, id);
  if (!file) die(`file for ${id} not found`);
  const rel = relative(root, file).replaceAll('\\', '/');
  const text = readFileSync(file, 'utf8');
  const issue = parseTrackingIssue(text);
  if (issue === null) die(`no Tracking Issue number in ${rel}`);
  const edit = rewriteStatusLine(text, st.display);
  if (!edit.found) die(`no "- **Status:**" line in ${rel}`);

  const done = [];
  if (dryRun) {
    console.log(`file edit: ${rel}: Status \`${edit.previous}\` -> \`${st.display}\`${edit.changed ? '' : ' (no change)'}`);
    console.log(fmt(['issue', 'view', String(issue), '--json', 'id,labels']) + '   # read-only, skipped in dry-run');
    console.log(fmt(['issue', 'edit', String(issue), '--remove-label', '<existing status:* labels>', '--add-label', st.label]));
    console.log(fmt(['api', 'graphql', '-f', `query=${ITEM_QUERY}`, '-f', 'id=<issue node id>']) + '   # resolve project item id');
    console.log(fmt(['api', 'graphql', '-f', `query=${OPTION_QUERY}`, '-f', `p=${PROJECT_ID}`]) + `   # resolve option id for "${st.option}"`);
    console.log(fmt(['api', 'graphql', '-f', `query=${SET_MUTATION}`, '-f', `p=${PROJECT_ID}`, '-f', 'i=<item id>', '-f', `f=${STATUS_FIELD_ID}`, '-f', `o=<option id: ${st.option}>`]));
    if (status === 'done') console.log(fmt(['issue', 'close', String(issue)]));
    console.log(`task-sync [dry-run]: ${id} -> ${st.display} (issue #${issue}); nothing changed`);
    return;
  }

  // Resolve every ID read-only first so a lookup failure leaves all mirrors untouched.
  let view, itemId, optionId;
  try {
    view = JSON.parse(gh(['issue', 'view', String(issue), '--json', 'id,labels,state']));
    const items = JSON.parse(gh(['api', 'graphql', '-f', `query=${ITEM_QUERY}`, '-f', `id=${view.id}`]));
    itemId = items.data.node.projectItems.nodes.find((n) => n.project.id === PROJECT_ID)?.id;
    const field = JSON.parse(gh(['api', 'graphql', '-f', `query=${OPTION_QUERY}`, '-f', `p=${PROJECT_ID}`]));
    optionId = field.data.node.field.options.find((o) => o.name === st.option)?.id;
  } catch (e) {
    die(`lookup failed for issue #${issue} (${firstLine(e)}); nothing changed`);
  }
  if (!itemId) die(`issue #${issue} has no item on Project #1; nothing changed`);
  if (!optionId) die(`Project Status option "${st.option}" not found; nothing changed`);

  try {
    if (edit.changed) writeFileSync(file, edit.text);
    done.push('file');
    const { remove, add } = diffStatusLabels(view.labels.map((l) => l.name), status);
    if (remove.length || add.length) {
      const args = ['issue', 'edit', String(issue)];
      if (remove.length) args.push('--remove-label', remove.join(','));
      if (add.length) args.push('--add-label', add.join(','));
      gh(args);
    }
    done.push('labels');
    gh(['api', 'graphql', '-f', `query=${SET_MUTATION}`, '-f', `p=${PROJECT_ID}`, '-f', `i=${itemId}`, '-f', `f=${STATUS_FIELD_ID}`, '-f', `o=${optionId}`]);
    done.push('board');
    if (status === 'done' && view.state !== 'CLOSED') gh(['issue', 'close', String(issue)]);
    if (status === 'done') done.push('issue-closed');
  } catch (e) {
    die(`failed after updating [${done.join(', ') || 'nothing'}] for ${id}/#${issue}: ${firstLine(e)}`);
  }
  console.log(`task-sync: ${id} -> ${st.display} (issue #${issue}); updated ${done.join(', ')}`);
}

/**
 * Creates a mirrored GitHub Issue, adds it to Project #1, backfills `- **Tracking Issue:**`,
 * sets the Project Status field, and attaches a native sub-issue + parent Derived Tasks entry.
 */
export function createIssue(root, id, status, { summary, dryRun = false, runGh = gh, log = console.log }) {
  if (!/^(TASK|US)-\d{4}$/.test(id)) throw new Error(`invalid id "${id}"`);
  if (!CREATE_STATUSES.includes(status)) {
    throw new Error(`create-issue status must be draft|ready|blocked, got "${status}"`);
  }
  const cleanSummary = String(summary ?? '').trim();
  if (!cleanSummary) throw new Error('create-issue requires a non-empty --summary');

  const file = findCanonicalFile(root, id);
  if (!file) {
    const archived = id.startsWith('TASK-') ? findArchivedTaskFile(root, id) : null;
    if (archived) {
      const relArch = relative(root, archived).replaceAll('\\', '/');
      die(`file for ${id} is already archived at ${relArch}; refusing to create issue`);
    }
    die(`file for ${id} not found`);
  }
  const rel = relative(root, file).replaceAll('\\', '/');
  const text = readFileSync(file, 'utf8');
  const existingIssue = parseTrackingIssue(text);
  if (existingIssue !== null) {
    die(`${id} already has Tracking Issue #${existingIssue} in ${rel}; refusing to create duplicate`);
  }

  const meta = parseCreateIssueMeta(text, id);
  if (!meta.hasTrackingLine) die(`no "- **Tracking Issue:**" line in ${rel}`);
  if (!meta.hasStatusLine) die(`no "- **Status:**" line in ${rel}`);

  const parentStoryFile = meta.parentStoryId ? findCanonicalFile(root, meta.parentStoryId) : null;
  let parentIssue = meta.parentIssue;
  if (parentIssue === null && parentStoryFile) {
    parentIssue = parseTrackingIssue(readFileSync(parentStoryFile, 'utf8'));
  }

  const st = STATUSES[status];
  const typeLabel = id.startsWith('US-') ? 'type:story' : 'type:task';
  const labels = [typeLabel, ...meta.areaLabels, st.label];
  const body = buildIssueBody(id, rel, meta, cleanSummary);

  if (dryRun) {
    log(fmt(['issue', 'create', '--title', meta.title, '--label', labels.join(','), '--body', body]));
    log(fmt(['project', 'item-add', PROJECT_NUMBER, '--owner', PROJECT_OWNER, '--url', '<issue url>', '--format', 'json']));
    log(`file edit: ${rel}: Tracking Issue -> \`#<new>\`, Status -> \`${st.display}\``);
    log(fmt(['api', 'graphql', '-f', `query=${OPTION_QUERY}`, '-f', `p=${PROJECT_ID}`]) + `   # resolve option id for "${st.option}"`);
    log(fmt(['api', 'graphql', '-f', `query=${SET_MUTATION}`, '-f', `p=${PROJECT_ID}`, '-f', 'i=<item id>', '-f', `f=${STATUS_FIELD_ID}`, '-f', `o=<option id: ${st.option}>`]));
    if (parentIssue !== null) {
      log(fmt(['issue', 'view', String(parentIssue), '--json', 'id']));
      log(fmt(['issue', 'view', '<new>', '--json', 'id']));
      log(`gh api graphql --input -   # addSubIssue(issueId=<#${parentIssue} node>, subIssueId=<new node>)`);
      log(fmt(['issue', 'view', String(parentIssue), '--json', 'body']) + '   # check/update Derived Tasks');
      log(fmt(['issue', 'edit', String(parentIssue), '--body', '<updated Derived Tasks>']));
      if (parentStoryFile) {
        const relStory = relative(root, parentStoryFile).replaceAll('\\', '/');
        log(`file edit: ${relStory}: ensure Derived Tasks links ${basename(file)} (\`#<new>\`)`);
      }
    } else if (meta.parentStoryId) {
      log(`note: ${meta.parentStoryId} has no Tracking Issue yet; sub-issue link skipped`);
    }
    log(`task-sync [dry-run]: create-issue ${id} (${st.display}); nothing changed`);
    return { dryRun: true, id, status, title: meta.title, labels, body, parentIssue };
  }

  const issueUrl = runGh(['issue', 'create', '--title', meta.title, '--label', labels.join(','), '--body', body]);
  const urlMatch = /\/issues\/(\d+)$/.exec(issueUrl);
  if (!urlMatch) die(`unexpected gh issue create output: ${issueUrl}`);
  const issueNum = Number(urlMatch[1]);

  // Backfill Tracking Issue and Status immediately so a downstream failure never leaves an orphan on retry.
  const tracked = rewriteTrackingIssueLine(text, issueNum);
  const statusEdited = rewriteStatusLine(tracked.text, st.display);
  writeFileSync(file, statusEdited.text);

  const done = ['issue', 'file'];
  try {
    const itemOut = runGh(['project', 'item-add', PROJECT_NUMBER, '--owner', PROJECT_OWNER, '--url', issueUrl, '--format', 'json']);
    let itemId = JSON.parse(itemOut || '{}')?.id;
    let childNodeId = null;
    if (!itemId) {
      childNodeId = JSON.parse(runGh(['issue', 'view', String(issueNum), '--json', 'id'])).id;
      const items = JSON.parse(runGh(['api', 'graphql', '-f', `query=${ITEM_QUERY}`, '-f', `id=${childNodeId}`]));
      itemId = items.data.node.projectItems.nodes.find((n) => n.project.id === PROJECT_ID)?.id;
    }
    if (!itemId) die(`failed to add issue #${issueNum} to Project #1`);
    done.push('project-item');

    const field = JSON.parse(runGh(['api', 'graphql', '-f', `query=${OPTION_QUERY}`, '-f', `p=${PROJECT_ID}`]));
    const optionId = field.data.node.field.options.find((o) => o.name === st.option)?.id;
    if (!optionId) die(`Project Status option "${st.option}" not found`);
    runGh(['api', 'graphql', '-f', `query=${SET_MUTATION}`, '-f', `p=${PROJECT_ID}`, '-f', `i=${itemId}`, '-f', `f=${STATUS_FIELD_ID}`, '-f', `o=${optionId}`]);
    done.push('board');

    if (parentIssue !== null) {
      const parentNodeId = JSON.parse(runGh(['issue', 'view', String(parentIssue), '--json', 'id'])).id;
      if (!childNodeId) childNodeId = JSON.parse(runGh(['issue', 'view', String(issueNum), '--json', 'id'])).id;
      const payload = JSON.stringify({
        query: ADD_SUB_ISSUE_MUTATION,
        variables: { p: parentNodeId, c: childNodeId },
      });
      runGh(['api', 'graphql', '--input', '-'], payload);
      done.push('sub-issue');

      const parentBody = JSON.parse(runGh(['issue', 'view', String(parentIssue), '--json', 'body'])).body ?? '';
      const nextParentBody = upsertIssueDerivedTask(parentBody, { id, issue: issueNum, title: meta.title });
      if (nextParentBody.changed) {
        runGh(['issue', 'edit', String(parentIssue), '--body', nextParentBody.text]);
        done.push('parent-issue-body');
      }
      if (parentStoryFile) {
        const storyText = readFileSync(parentStoryFile, 'utf8');
        const nextStory = upsertStoryDerivedTask(storyText, { id, issue: issueNum, taskFileName: basename(file) });
        if (nextStory.changed) {
          writeFileSync(parentStoryFile, nextStory.text);
          done.push('parent-story-file');
        }
      }
    }
  } catch (e) {
    die(`failed after updating [${done.join(', ')}] for ${id}/#${issueNum}: ${firstLine(e)}`);
  }

  log(`task-sync: create-issue ${id} -> #${issueNum} (${st.display}); updated ${done.join(', ')}`);
  return { dryRun: false, id, issue: issueNum, url: issueUrl, parentIssue, done };
}

function taskStatus(text) {
  return rewriteStatusLine(text, '').previous;
}

/** Status of a task file in the tasks dir or any archive folder; null if not found. */
function findTaskStatus(root, id) {
  const tasks = join(root, 'docs', 'delivery', 'tasks');
  const live = findCanonicalFile(root, id);
  if (live) return taskStatus(readFileSync(live, 'utf8'));
  const archive = join(tasks, 'archive');
  if (!existsSync(archive)) return null;
  for (const d of readdirSync(archive)) {
    const hit = existsSync(join(archive, d)) && readdirSync(join(archive, d)).find((f) => f.startsWith(`${id}-`) && f.endsWith('.md'));
    if (hit) return taskStatus(readFileSync(join(archive, d, hit), 'utf8'));
  }
  return null;
}

/** Task ids listed under the `## Derived Tasks` heading of a story. */
function derivedTaskIds(text) {
  const m = /^## Derived Tasks\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text);
  return m ? [...new Set(m[1].match(/TASK-\d{4}/g) ?? [])] : [];
}

/**
 * Sweeps In Review tasks whose Tracking Issue is CLOSED: done sync, then archive.
 * Injectable: issueState(n) -> 'OPEN'|'CLOSED', syncDone(id), log(line).
 */
export function sweepTasks(root, { dryRun, issueState, syncDone, log = console.log }) {
  const tasksDir = join(root, 'docs', 'delivery', 'tasks');
  const swept = [];
  const failed = [];
  const files = existsSync(tasksDir) ? readdirSync(tasksDir).filter((f) => /^TASK-\d{4}-.*\.md$/.test(f)).sort() : [];
  for (const f of files) {
    const id = f.slice(0, 9);
    try {
      const text = readFileSync(join(tasksDir, f), 'utf8');
      const status = taskStatus(text);
      if (status !== 'In Review') continue;
      const issue = parseTrackingIssue(text);
      if (issue === null || issueState(issue) !== 'CLOSED') continue;
      const parent = /^- \*\*Parent User Story:\*\* `(US-\d{4})`/m.exec(text)?.[1];
      const dirName = parent ?? 'misc';
      // Validate the archive target first so a failure cannot leave a half-synced task behind.
      archiveTask(root, id, dirName, { dryRun: true });
      if (!dryRun) {
        syncDone(id);
        archiveTask(root, id, dirName, { dryRun });
      }
      swept.push({ id, issue, dirName });
      log(`task-sync${dryRun ? ' [dry-run]' : ''}: sweep ${id} (issue #${issue} CLOSED) -> done + archive/${dirName}${dryRun ? ' (not executed)' : ''}`);
    } catch (e) {
      failed.push({ id, error: firstLine(e) });
      log(`task-sync: sweep skip ${id}: ${firstLine(e)}`);
    }
  }
  const storiesAllDone = [];
  const storiesDir = join(root, ...STORIES_DIR);
  for (const us of [...new Set(swept.map((s) => s.dirName).filter((d) => d !== 'misc'))]) {
    const f = existsSync(storiesDir) && readdirSync(storiesDir).find((n) => n.startsWith(`${us}-`) && n.endsWith('.md'));
    if (!f) continue;
    const ids = derivedTaskIds(readFileSync(join(storiesDir, f), 'utf8'));
    const done = ids.length > 0 && ids.every((id) => swept.some((s) => s.id === id) || findTaskStatus(root, id) === 'Done');
    if (done) {
      storiesAllDone.push(us);
      log(`task-sync: ${us} has all derived tasks Done; close it manually (not auto-closed)`);
    }
  }
  log(`task-sync${dryRun ? ' [dry-run]' : ''}: sweep ${swept.length} task(s)`);
  return { swept, failed, storiesAllDone };
}

function firstLine(e) {
  return String(e?.stderr || e?.message || e).trim().split('\n')[0];
}

/** Parses CLI arguments for `create-issue`. */
export function parseCreateIssueArgs(argv) {
  let dryRun = false;
  let summary = null;
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') {
      dryRun = true;
    } else if (a === '--summary') {
      if (i + 1 >= argv.length) throw new Error('--summary requires a value');
      summary = argv[++i];
    } else if (a.startsWith('--summary=')) {
      summary = a.slice('--summary='.length);
    } else {
      positional.push(a);
    }
  }
  if (positional.length !== 3 || positional[0] !== 'create-issue') {
    throw new Error('invalid create-issue arguments');
  }
  const [, id, status] = positional;
  if (!/^(TASK|US)-\d{4}$/.test(id) || !CREATE_STATUSES.includes(status) || !summary?.trim()) {
    throw new Error('invalid create-issue arguments');
  }
  return { id, status, summary: summary.trim(), dryRun };
}

function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const args = argv.filter((a) => a !== '--dry-run');
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const usage = 'usage: task-sync.mjs <TASK-NNNN|US-NNNN> <draft|ready|in-progress|in-review|blocked|done> [--dry-run] | create-issue <TASK-NNNN|US-NNNN> <draft|ready|blocked> --summary "<text>" [--dry-run] | archive <TASK-NNNN> <US-NNNN|misc> [--dry-run] | sweep [--dry-run]';
  if (args[0] === 'create-issue') {
    try {
      const parsed = parseCreateIssueArgs(argv);
      createIssue(root, parsed.id, parsed.status, { summary: parsed.summary, dryRun: parsed.dryRun });
    } catch (e) {
      fail(e.message === 'invalid create-issue arguments' ? usage : e.message);
    }
    return;
  }
  if (args[0] === 'sweep') {
    if (args.length !== 1) fail(usage);
    try {
      const r = sweepTasks(root, {
        dryRun,
        issueState: (n) => JSON.parse(gh(['issue', 'view', String(n), '--json', 'state'])).state,
        syncDone: (id) => syncStatus(root, id, 'done', false),
      });
      if (r.failed.length) fail(`sweep: ${r.failed.length} task(s) failed: ${r.failed.map((x) => x.id).join(', ')}`);
    } catch (e) {
      fail(e.message);
    }
    return;
  }
  if (args[0] === 'archive') {
    if (args.length !== 3) fail(usage);
    try {
      const r = archiveTask(root, args[1], args[2], { dryRun });
      const rel = (p) => relative(root, p).replaceAll('\\', '/');
      console.log(`task-sync${dryRun ? ' [dry-run]' : ''}: archive ${rel(r.src)} -> ${rel(r.dest)} via ${r.method}${r.hasLinks ? '; links rewritten' : '; no links to rewrite'}${dryRun ? ' (not executed)' : ''}`);
    } catch (e) {
      fail(e.message);
    }
    return;
  }
  if (args.length !== 2 || !/^(TASK|US)-\d{4}$/.test(args[0]) || !STATUSES[args[1]]) fail(usage);
  try {
    syncStatus(root, args[0], args[1], dryRun);
  } catch (e) {
    fail(e.message);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
