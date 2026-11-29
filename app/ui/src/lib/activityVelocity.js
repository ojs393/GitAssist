/**
 * Activity → By repo velocity helpers.
 * Rolls up commits/PRs, who (author/agent), and lines/files from log entries.
 */

const COMMIT_TABS = new Set(['commit', 'docs_commit', 'merge']);
const PR_TABS = new Set(['pr_create', 'pr_update', 'pr_comment', 'review']);
const PR_OPEN_TABS = new Set(['pr_create']);
const PR_MERGE_TABS = new Set(['merge']); // gh pr merge classified as merge

export function repoName(path) {
  return path ? String(path).split(/[\\/]/).filter(Boolean).pop() : '';
}

/** Infer agent when older log lines lack `agent`. */
export function inferAgent(entry) {
  if (entry?.agent) return String(entry.agent);
  const blob = [...(entry?.messages || []), entry?.body || ''].join('\n').toLowerCase();
  if (!blob) return '';
  if (blob.includes('claude')) return 'claude';
  if (blob.includes('cursor')) return 'cursor';
  if (blob.includes('copilot')) return 'copilot';
  if (blob.includes('codex')) return 'codex';
  if (blob.includes('gemini')) return 'gemini';
  if (blob.includes('aider')) return 'aider';
  if (blob.includes('co-author') || blob.includes('attribution')) return 'agent';
  return '';
}

export function eventKind(entry) {
  const tab = entry?.tab || '';
  const source = entry?.source || '';
  // gh pr merge is classified as Tab::Merge — count as PR merge, not a local commit.
  if (PR_MERGE_TABS.has(tab) && source === 'gh') return 'pr_merge';
  if (COMMIT_TABS.has(tab)) return 'commit';
  if (PR_OPEN_TABS.has(tab)) return 'pr_open';
  if (PR_TABS.has(tab)) return 'pr';
  if (tab === 'issue') return 'issue';
  return 'other';
}

function bumpWho(map, key) {
  if (!key) return;
  map.set(key, (map.get(key) || 0) + 1);
}

function topKeys(map, n = 3) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([id, count]) => ({ id, count }));
}

/**
 * @param {Array<Record<string, unknown>>} entries
 * @param {number} sinceUnix
 */
export function rollupByRepo(entries, sinceUnix) {
  const map = new Map();
  for (const e of entries || []) {
    if (!e?.repo || (e.ts ?? 0) < sinceUnix) continue;
    const path = e.repo;
    const row = map.get(path) || {
      path,
      name: repoName(path) || path,
      fixed: 0,
      blocked: 0,
      warned: 0,
      clean: 0,
      total: 0,
      last: 0,
      commits: 0,
      prsOpened: 0,
      prsMerged: 0,
      prs: 0,
      files: 0,
      additions: 0,
      deletions: 0,
      authors: new Map(),
      agents: new Map(),
    };
    row.total += 1;
    row.last = Math.max(row.last, e.ts ?? 0);
    if (e.outcome === 'fixed') row.fixed += 1;
    else if (e.outcome === 'blocked') row.blocked += 1;
    else if (e.outcome === 'warned') row.warned += 1;
    else if (e.outcome === 'clean') row.clean += 1;

    const kind = eventKind(e);
    if (kind === 'commit') row.commits += 1;
    if (kind === 'pr_open') {
      row.prsOpened += 1;
      row.prs += 1;
    } else if (kind === 'pr_merge') {
      row.prsMerged += 1;
      row.prs += 1;
    } else if (kind === 'pr') {
      row.prs += 1;
    }

    row.files += Number(e.files) || 0;
    row.additions += Number(e.additions) || 0;
    row.deletions += Number(e.deletions) || 0;

    bumpWho(row.authors, String(e.author || '').trim());
    bumpWho(row.agents, inferAgent(e));

    map.set(path, row);
  }

  return [...map.values()]
    .map((r) => ({
      ...r,
      topAuthors: topKeys(r.authors),
      topAgents: topKeys(r.agents),
      authors: undefined,
      agents: undefined,
    }))
    .sort((a, b) => b.total - a.total || b.last - a.last);
}

export function weekTotals(rows) {
  const list = rows || [];
  return {
    repos: list.length,
    fixed: list.reduce((n, r) => n + r.fixed, 0),
    blocked: list.reduce((n, r) => n + r.blocked, 0),
    warned: list.reduce((n, r) => n + r.warned, 0),
    events: list.reduce((n, r) => n + r.total, 0),
    commits: list.reduce((n, r) => n + r.commits, 0),
    prsOpened: list.reduce((n, r) => n + r.prsOpened, 0),
    prsMerged: list.reduce((n, r) => n + r.prsMerged, 0),
    files: list.reduce((n, r) => n + r.files, 0),
    additions: list.reduce((n, r) => n + r.additions, 0),
    deletions: list.reduce((n, r) => n + r.deletions, 0),
  };
}

/** Short who label for a feed row. */
export function whoLabel(entry) {
  const agent = inferAgent(entry);
  const author = String(entry?.author || '').trim();
  if (author && agent) return `${author} · ${agent}`;
  if (author) return author;
  if (agent) return agent;
  return '';
}

export function diffLabel(entry) {
  const files = Number(entry?.files) || 0;
  const add = Number(entry?.additions) || 0;
  const del = Number(entry?.deletions) || 0;
  if (!files && !add && !del) return '';
  const bits = [];
  if (files) bits.push(`${files} file${files === 1 ? '' : 's'}`);
  if (add || del) bits.push(`+${add}/−${del}`);
  return bits.join(' · ');
}
