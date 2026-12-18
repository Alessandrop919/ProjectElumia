#!/usr/bin/env node
/**
 * Task status sync and archiving.
 *
 * Usage:
 *   node scripts/task-sync.mjs <TASK-NNNN|US-NNNN> <draft|ready|in-progress|in-review|blocked|done> [--dry-run]
 *   node scripts/task-sync.mjs archive <TASK-NNNN> <US-NNNN|misc> [--dry-run]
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
 * non-sibling relative links for the two extra directory levels.
 *
 * Uses the local `gh` authentication; no tokens are read or printed.
 * Not handled (shortcut: manual, upgrade when it hurts): reopening an Issue when
 * leaving `done`, and updating `Derived Tasks` links in user stories on archive.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PROJECT_ID = 'PVT_kwHOBdqvi84Bt-ji';
export const STATUS_FIELD_ID = 'PVTSSF_lAHOBdqvi84Bt-jizhsFRrE';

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
  return { src, dest, method, hasLinks: /\]\(\.\.\//.test(readFileSync(dryRun ? src : dest, 'utf8')) };
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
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

function fail(msg) {
  console.error(`task-sync: ${msg}`);
  process.exit(1);
}

function syncStatus(root, id, status, dryRun) {
  const st = STATUSES[status];
  const file = findCanonicalFile(root, id);
  if (!file) fail(`file for ${id} not found`);
  const rel = relative(root, file).replaceAll('\\', '/');
  const text = readFileSync(file, 'utf8');
  const issue = parseTrackingIssue(text);
  if (issue === null) fail(`no Tracking Issue number in ${rel}`);
  const edit = rewriteStatusLine(text, st.display);
  if (!edit.found) fail(`no "- **Status:**" line in ${rel}`);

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
    fail(`lookup failed for issue #${issue} (${firstLine(e)}); nothing changed`);
  }
  if (!itemId) fail(`issue #${issue} has no item on Project #1; nothing changed`);
  if (!optionId) fail(`Project Status option "${st.option}" not found; nothing changed`);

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
    fail(`failed after updating [${done.join(', ') || 'nothing'}] for ${id}/#${issue}: ${firstLine(e)}`);
  }
  console.log(`task-sync: ${id} -> ${st.display} (issue #${issue}); updated ${done.join(', ')}`);
}

function firstLine(e) {
  return String(e?.stderr || e?.message || e).trim().split('\n')[0];
}

function main(argv) {
  const dryRun = argv.includes('--dry-run');
  const args = argv.filter((a) => a !== '--dry-run');
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const usage = 'usage: task-sync.mjs <TASK-NNNN|US-NNNN> <draft|ready|in-progress|in-review|blocked|done> [--dry-run] | archive <TASK-NNNN> <US-NNNN|misc> [--dry-run]';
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
  syncStatus(root, args[0], args[1], dryRun);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
