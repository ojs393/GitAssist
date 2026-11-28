/**
 * Repos that belong on the Overview Destinations graph.
 * Drops vendored deps (Cemu/dependencies), worktrees, and temp clones —
 * those show up as "public packages I never pushed to".
 */

const SKIP_PATH = /\/(dependencies|\.worktrees|node_modules|vendor)\b/i;
const SKIP_TMP = /(?:^|\/)(?:var\/folders|tmp|T\/\.tmp)/i;

/** Default Destinations cap — includes older pushes, not only this week's work. */
export const GRAPH_REPO_LIMIT = 15;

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
  // Published / synced from this machine (push or remote-tracking activity).
  if (repo?.last_push || repo?.last_sync) {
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
/** Evidence you published or fetched remotes — ages well for Destinations. */
const publishActivity = (x) => Math.max(x?.last_push ?? 0, x?.last_sync ?? 0);

function normalizeRemoteUrl(url) {
  return String(url || '')
    .trim()
    .toLowerCase()
    .replace(/\.git$/, '')
    .replace(/^git@github\.com:/, 'github.com/')
    .replace(/^https?:\/\/github\.com\//, 'github.com/')
    .replace(/^ssh:\/\/git@github\.com\//, 'github.com/');
}

function remoteKey(rem) {
  return `${String(rem?.name || '').toLowerCase()}|${normalizeRemoteUrl(rem?.url)}`;
}

function mergeRemotes(a = [], b = []) {
  const out = [];
  const seen = new Set();
  for (const rem of [...(a || []), ...(b || [])]) {
    const key = remoteKey(rem);
    if (!key || key === '|' || seen.has(key)) continue;
    seen.add(key);
    out.push(rem);
  }
  return out;
}

function hubsFromRepo(repo) {
  const hubs = new Set();
  for (const h of repo?.graph_hubs || []) {
    if (h === 'public' || h === 'private') hubs.add(h);
  }
  if (repo?.visibility === 'public') hubs.add('public');
  if (repo?.visibility === 'private') hubs.add('private');
  for (const rem of repo?.remotes || []) {
    const name = String(rem?.name || '').toLowerCase();
    if (name === 'public') hubs.add('public');
    if (name === 'private') hubs.add('private');
    const vis = String(rem?.visibility || '').toLowerCase();
    if (vis === 'public') hubs.add('public');
    if (vis === 'private') hubs.add('private');
  }
  return [...hubs];
}

/**
 * Identity for Destinations: the set of GitHub remotes, not just origin slug.
 * Keeps MamaDirect (Archer + MamaDirect) separate from Archer (Archer + private).
 */
export function graphIdentityKey(repo) {
  const urls = [...new Set(
    (repo?.remotes || [])
      .map((r) => normalizeRemoteUrl(r?.url))
      .filter(Boolean),
  )].sort();
  if (urls.length) return `urls:${urls.join('|')}`;
  const slug = String(repo?.slug || '').toLowerCase();
  if (slug) return `slug:${slug}`;
  return `path:${String(repo?.path || '').toLowerCase()}`;
}

function mergeRepos(a, b) {
  const remotes = mergeRemotes(a.remotes, b.remotes);
  const graph_hubs = [...new Set([...hubsFromRepo(a), ...hubsFromRepo(b)])];
  const richer = (a.remotes?.length || 0) >= (b.remotes?.length || 0) ? a : b;
  const newer = activity(a) >= activity(b) ? a : b;
  return {
    ...newer,
    remotes,
    graph_hubs: graph_hubs.length ? graph_hubs : newer.graph_hubs || richer.graph_hubs,
    last_push: Math.max(a.last_push ?? 0, b.last_push ?? 0) || null,
    last_commit: Math.max(a.last_commit ?? 0, b.last_commit ?? 0) || null,
    last_sync: Math.max(a.last_sync ?? 0, b.last_sync ?? 0) || null,
    visibility:
      a.visibility === 'public' || b.visibility === 'public'
        ? 'public'
        : newer.visibility || richer.visibility,
  };
}

/** Prefer one working copy per remote-set; merge so dual-publish isn't lost. */
export function dedupeGraphRepos(repos) {
  const byKey = new Map();
  for (const r of repos || []) {
    const key = graphIdentityKey(r);
    if (!key || key === 'path:') continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...r, graph_hubs: hubsFromRepo(r) });
      continue;
    }
    byKey.set(key, mergeRepos(prev, r));
  }
  return [...byKey.values()];
}

/** Working copies that publish to both a public and a private remote. */
export function isDualPublishRepo(repo) {
  const hubs = new Set((repo?.graph_hubs || []).filter((h) => h === 'public' || h === 'private'));
  if (hubs.size >= 2) return true;
  const names = new Set((repo?.remotes || []).map((r) => String(r?.name || '').toLowerCase()).filter(Boolean));
  if (names.size < 2) return false;
  return names.has('public') || names.has('private');
}

/**
 * Destinations set: up to `limit` working copies you've published from,
 * including older pushes. Dual-publish remotes stay on the graph.
 */
export function takeRecentGraphRepos(repos, limit = GRAPH_REPO_LIMIT) {
  const list = [...(repos || [])];
  const byPublish = (a, b) => publishActivity(b) - publishActivity(a) || activity(b) - activity(a);
  const dual = list.filter((r) => isDualPublishRepo(r) && publishActivity(r) > 0).sort(byPublish);
  const published = list
    .filter((r) => !isDualPublishRepo(r) && publishActivity(r) > 0)
    .sort(byPublish);
  const rest = list
    .filter((r) => publishActivity(r) <= 0)
    .sort((a, b) => activity(b) - activity(a));

  const out = [];
  const seen = new Set();
  const take = (arr) => {
    for (const r of arr) {
      if (out.length >= limit) break;
      const key = graphIdentityKey(r);
      if (!key || key === 'path:' || seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
  };
  take(dual);
  take(published);
  take(rest);
  return out;
}

/**
 * Expand a repo onto Destinations hubs.
 * Dual-remote setups appear under both Public and Private.
 */
export function expandReposForGraph(repos) {
  const out = [];
  for (const r of repos || []) {
    const hubs = Array.isArray(r.graph_hubs) && r.graph_hubs.length
      ? r.graph_hubs.filter((h) => h === 'public' || h === 'private')
      : r.visibility === 'public'
        ? ['public']
        : ['private'];
    const unique = [...new Set(hubs.length ? hubs : ['private'])];
    for (const visibility of unique) {
      out.push({ ...r, visibility, graph_hub: visibility });
    }
  }
  return out;
}
