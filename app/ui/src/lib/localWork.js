/** Local machine → Local work list helpers. */

export function nameOf(path) {
  return String(path || '')
    .split(/[\\/]/)
    .filter(Boolean)
    .pop() || String(path || '');
}

/**
 * Normalize IPC rows from repos_work_summaries.
 * Accepts [path, status] tuples or { path, status } / flat { path, ...status } objects.
 */
export function normalizeWorkRow(row, repos = []) {
  if (row == null) return null;
  const path = Array.isArray(row) ? row[0] : (row.path ?? row[0]);
  if (!path) return null;
  let status = {};
  if (Array.isArray(row)) {
    status = row[1] && typeof row[1] === 'object' ? row[1] : {};
  } else if (row.status && typeof row.status === 'object') {
    status = row.status;
  } else {
    const { path: _p, status: _s, name: _n, ...rest } = row;
    status = rest;
  }
  const repo = repos.find((r) => r.path === path);
  return {
    path,
    name: repo?.name || nameOf(path),
    ahead: Number(status.ahead) || 0,
    behind: Number(status.behind) || 0,
    dirty: Number(status.dirty) || 0,
    staged: Number(status.staged) || 0,
    branch: status.branch || '',
    upstream: status.upstream ?? null,
    additions: Number(status.additions) || 0,
    deletions: Number(status.deletions) || 0,
  };
}

export function needsWork(row) {
  return (row.ahead || 0) + (row.behind || 0) + (row.dirty || 0) + (row.staged || 0) > 0;
}

export function orderWorkRows(rows) {
  return (rows ?? [])
    .slice()
    .sort((a, b) => Number(needsWork(b)) - Number(needsWork(a)) || a.name.localeCompare(b.name));
}

export function workLine(row) {
  const bits = [];
  if (row.ahead) bits.push(`${row.ahead} ahead`);
  if (row.behind) bits.push(`${row.behind} behind`);
  if (row.dirty) bits.push(`${row.dirty} dirty`);
  if (row.staged) bits.push(`${row.staged} staged`);
  const status = bits.length ? bits.join(' · ') : 'Clean';
  return row.branch ? `${row.branch} · ${status}` : status;
}

/** Cap how many repos we probe in one Local work refresh. */
export const LOCAL_WORK_BATCH = 40;
