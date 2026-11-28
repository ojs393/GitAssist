/**
 * Repos that belong on the Overview Destinations graph.
 * Drops vendored deps (Cemu/dependencies), worktrees, and temp clones —
 * those show up as "public packages I never pushed to".
 */

const SKIP_PATH = /\/(dependencies|\.worktrees|node_modules|vendor)\b/i;
const SKIP_TMP = /(?:^|\/)(?:var\/folders|tmp|T\/\.tmp)/i;

function remoteOwners(repo) {
  const out = new Set();
  const login = String(repo?.avatar_login || '').trim().toLowerCase();
  if (login) out.add(login);
  const slug = String(repo?.slug || '');
  if (slug.includes('/')) out.add(slug.split('/')[0].toLowerCase());
  for (const rem of repo?.remotes || []) {
    const m = String(rem?.url || '').match(/github\.com[:/]([^/]+)\//i);
    if (m) out.add(m[1].toLowerCase());
  }
  return out;
}

export function isDestinationsGraphRepo(repo, githubUser = '') {
  const path = String(repo?.path || '');
  if (!path) return false;
  if (SKIP_PATH.test(path) || SKIP_TMP.test(path)) return false;

  const user = String(githubUser || '').trim().toLowerCase();
  const owners = remoteOwners(repo);
  if (user && owners.has(user)) return true;
  // Published from this machine.
  if (repo?.last_push) {
    // Still never show temp/Downloads dependency trees.
    if (/\/Downloads\/Cemu\b/i.test(path)) return false;
    return owners.size > 0;
  }
  // Org remotes outside Downloads (personal clones of orgs you publish with).
  if (owners.size && user && ![...owners].every((o) => o === user)) {
    if (/\/Downloads\//i.test(path)) return false;
    return true;
  }
  return false;
}

const activity = (x) => Math.max(x?.last_push ?? 0, x?.last_commit ?? 0, x?.last_sync ?? 0);

/** Prefer one working copy per GitHub slug (newest activity wins). */
export function dedupeGraphRepos(repos) {
  const byKey = new Map();
  for (const r of repos || []) {
    const key = String(r.slug || r.path || '').toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, r);
      continue;
    }
    if (activity(r) >= activity(prev)) byKey.set(key, r);
  }
  return [...byKey.values()];
}

/** Newest first, capped so the Destinations graph stays readable. */
export function takeRecentGraphRepos(repos, limit = 15) {
  return [...(repos || [])].sort((a, b) => activity(b) - activity(a)).slice(0, limit);
}
