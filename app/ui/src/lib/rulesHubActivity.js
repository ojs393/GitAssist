/** Scoped recent-activity helpers for Commits / PR hub cards. */

export function repoName(path) {
  return path ? String(path).split(/[\\/]/).filter(Boolean).pop() : '';
}

export function cleanMsg(message) {
  return String(message || '').replace(/^GitAssist \[[a-z_]+\] /, '');
}

/** Lower number = higher priority when sorting by outcome. */
export function outcomePriority(outcome) {
  const order = { blocked: 0, error: 1, fixed: 2, warned: 3, clean: 4 };
  return order[outcome] ?? 9;
}

export function nextSortMode(cur) {
  if (cur === 'recent') return 'outcome';
  if (cur === 'outcome') return 'repo';
  return 'recent';
}

export function sortLabel(mode) {
  if (mode === 'outcome') return 'By outcome';
  if (mode === 'repo') return 'By repo';
  return 'Newest';
}

export function rankActivity(a, b, mode = 'recent') {
  if (mode === 'repo') {
    const an = repoName(a.repo).toLowerCase();
    const bn = repoName(b.repo).toLowerCase();
    if (an !== bn) return an.localeCompare(bn);
  }
  if (mode === 'outcome') {
    const ao = outcomePriority(a.outcome);
    const bo = outcomePriority(b.outcome);
    if (ao !== bo) return ao - bo;
  }
  return (b.ts ?? 0) - (a.ts ?? 0);
}

/** Filter activity to one setup tab, sort, and optionally truncate. */
export function activityForTab(entries, tabId, { mode = 'recent', limit = 4 } = {}) {
  const rows = (entries ?? [])
    .filter((e) => e.tab === tabId)
    .slice()
    .sort((a, b) => rankActivity(a, b, mode));
  if (limit == null || limit < 0) return rows;
  return rows.slice(0, limit);
}

export function activityCount(entries, tabId) {
  return (entries ?? []).filter((e) => e.tab === tabId).length;
}
