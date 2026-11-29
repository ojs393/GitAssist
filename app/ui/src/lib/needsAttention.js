/**
 * Build Overview "Needs attention" groups from a health report.
 * Empty when nothing is open — callers must hide the whole section.
 */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   why?: string,
 *   href?: { section: string, opts?: Record<string, unknown> },
 *   action?: 'fix' | 'apply' | 'connect' | 'open',
 *   actionId?: string,
 *   actionPath?: string,
 *   popup?: 'agent' | 'info',
 *   popupId?: string,
 * }} AttentionItem
 *
 * @typedef {{
 *   key: string,
 *   label: string,
 *   count: number,
 *   severity: 'critical' | 'warning' | 'info',
 *   items: AttentionItem[],
 * }} AttentionAlert
 */

function repoName(path) {
  return String(path || '')
    .split(/[\\/]/)
    .filter(Boolean)
    .pop() || path || 'Repo';
}

/**
 * @param {any} report
 * @returns {AttentionAlert[]}
 */
export function buildAttentionAlerts(report) {
  if (!report?.turned_on) return [];

  /** @type {AttentionAlert[]} */
  const out = [];

  const broken = (report.items ?? []).filter((i) => i.state === 'attention');
  if (broken.length) {
    out.push({
      key: 'setup',
      label: 'Setup',
      count: broken.length,
      severity: 'critical',
      items: broken.map((i) => ({
        id: `setup:${i.id}`,
        title: i.label || i.id,
        why: i.summary || 'Needs a fix',
        href: { section: 'settings' },
        action: 'fix',
        actionId: i.id,
        popup: 'info',
        popupId: i.id,
      })),
    });
  }

  const agents = (report.adapters ?? []).filter(
    (a) => a.status === 'stale' || a.status === 'not_applied',
  );
  if (agents.length) {
    out.push({
      key: 'agents',
      label: 'Agents',
      count: agents.length,
      severity: 'warning',
      items: agents.map((a) => ({
        id: `agent:${a.id}`,
        title: a.name || a.id,
        why: a.status === 'stale' ? 'Out of date' : 'Not applied',
        href: { section: 'overview' },
        action: 'apply',
        actionId: a.id,
        popup: 'agent',
        popupId: a.id,
      })),
    });
  }

  const hooks = (report.repos ?? []).filter((r) => r.path && !r.connected);
  if (hooks.length) {
    out.push({
      key: 'hooks',
      label: 'Own hooks',
      count: hooks.length,
      severity: 'warning',
      items: hooks.map((r) => ({
        id: `hooks:${r.path}`,
        title: repoName(r.path),
        why: 'Using its own hooks — not GitAssist yet',
        href: { section: 'repos', opts: { repo: r.path, tab: 'work' } },
        action: 'connect',
        actionPath: r.path,
      })),
    });
  }

  // Optional: fold dirty/ahead local work into a "Work" group (see buildWorkAttention).
  return out;
}

/**
 * Optional Work queue from repo work summaries.
 * TODO(user): decide whether dirty / ahead / behind belong in Needs attention.
 *
 * @param {Array<{ path: string, name?: string, ahead?: number, behind?: number, dirty?: number, staged?: number }>} summaries
 * @returns {AttentionAlert | null}
 */
export function buildWorkAttention(summaries) {
  const items = (summaries ?? [])
    .filter((s) => (s.ahead || 0) + (s.behind || 0) + (s.dirty || 0) + (s.staged || 0) > 0)
    .map((s) => {
      const bits = [];
      if (s.ahead) bits.push(`${s.ahead} ahead`);
      if (s.behind) bits.push(`${s.behind} behind`);
      if (s.dirty) bits.push(`${s.dirty} dirty`);
      if (s.staged) bits.push(`${s.staged} staged`);
      return {
        id: `work:${s.path}`,
        title: s.name || repoName(s.path),
        why: bits.join(' · ') || 'Open work',
        href: { section: 'repos', opts: { repo: s.path, tab: 'work' } },
        action: 'open',
      };
    });
  if (!items.length) return null;
  return { key: 'work', label: 'Work', count: items.length, severity: 'info', items };
}

/** Total open items across all groups. */
export function attentionCount(alerts) {
  return (alerts ?? []).reduce((n, a) => n + (a.items?.length || a.count || 0), 0);
}
