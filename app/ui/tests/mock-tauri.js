// Browser harness backend for UI checks (open /harness.html with `npm run dev`).
// Fake data only — never mirror real machine repos in README screenshots.
const warn = (n) => ({ value: n, mode: 'warn' });
const base = { enabled: true, conventional: { value: 'off', mode: 'warn' }, template: '', sections_mode: 'warn', managed_table: false, banned_phrases: { value: [], mode: 'warn' }, strip_trailers: true };
const TABS = [
  ['commit', 'Commit messages', true, true, { subject_max: warn(72), body_max: warn(5000), wrap: { value: 72, mode: 'fix' } }],
  ['docs_commit', 'Docs commits', true, true, { subject_max: warn(72), body_max: warn(5000), wrap: { value: 72, mode: 'fix' } }],
  ['merge', 'Merge & squash commits', true, true, { subject_max: warn(100), body_max: warn(5000), wrap: { value: 72, mode: 'fix' } }],
  ['pr_create', 'New pull requests', false, true, { subject_max: warn(72), body_max: warn(10000) }],
  ['pr_update', 'Pull request updates', false, true, { subject_max: warn(72), body_max: warn(10000), growth_max: warn(3000) }],
  ['pr_comment', 'PR comments', false, false, { body_max: warn(5000) }],
  ['review', 'Code reviews', false, false, { body_max: warn(5000) }],
  ['issue', 'Issues', false, true, { subject_max: warn(100), body_max: warn(10000) }],
].map(([id, label, commit_message, has_title, extra]) => ({ id, label, commit_message, has_title, defaults: { ...base, ...extra } }));

let config = {
  version: 1, enabled: true, allow_project_overrides: false, log_bodies: false, watched_repos: [], auto_repair: true, repo_rule_files: true,
  branches: { enabled: true, base: 'main', protected: ['main', 'master'], protect_mode: 'warn', prefixes: [], naming_mode: 'warn', ideas: 'Open an issue for the idea first, then branch off main.' },
  global: {
    identity: { author_name: '', author_email: '', enforce_author: false },
    trailers: { strip_patterns: ['^\\s*Co-authored-by:.*$', '^.*Generated with \\[?Claude Code\\]?.*$', '^\\s*\\x{1F916}.*$'], strip_mode: 'fix', add: [] },
    style: { tone: 'terse', voice: 'imperative', detail: 'medium', notes: 'Write like I talk.' },
    docs: { patterns: ['*.md', 'docs/**', 'README*'] },
  },
  tabs: Object.fromEntries(TABS.map((t) => [t.id, {}])),
  ignore: { enabled: true, mode: 'fix', github_user: 'octo', lookup_visibility: true, every_repo: ['.DS_Store', '*.swp'], personal: [], organization: ['CLAUDE.local.md'], public: ['.env', '.env.*', '!.env.example', '*.pem'], private: [] },
};

let turnedOn = new URLSearchParams(location.search).get('off') === null;
const adapters = [
  ['claude', 'Claude Code', 'current'], ['cursor', 'Cursor', 'current'], ['copilot', 'GitHub Copilot', 'not_applied'],
  ['codex', 'OpenAI Codex', 'stale'], ['gemini', 'Gemini CLI', 'current'], ['aider', 'Aider', 'not_detected'],
].map(([id, name, status]) => ({ id, name, status, files: [`/home/user/.${id}/settings.json`], limits: ['Cloud runs are remote; local hooks cannot see them.'], manual: id === 'cursor' ? ['Cursor Settings → Git & Pull Requests: turn off Commit Attribution.', 'Cursor Settings → Rules: paste the GitAssist rules.'] : [] }));

const now = Math.floor(Date.now() / 1000);
/** Fifteen fake working copies for Destinations / Repos screenshots — fictional remotes only. */
const FAKE = [
  { name: 'northwind', owner: 'octo', vis: 'public', hubs: ['public', 'private'], remotes: [['origin', 'octo/northwind'], ['private', 'octo/northwind-private']], dual: true },
  { name: 'harbor', owner: 'octo', vis: 'private', hubs: ['public', 'private'], remotes: [['origin', 'octo/harbor-mstr'], ['public', 'octo/harbor']], dual: true },
  { name: 'lumen', owner: 'acme', vis: 'private', hubs: ['private'], remotes: [['origin', 'acme/lumen']] },
  { name: 'cedar', owner: 'octo', vis: 'public', hubs: ['public'], remotes: [['origin', 'octo/cedar']] },
  { name: 'quill', owner: 'octo', vis: 'private', hubs: ['private'], remotes: [['origin', 'octo/quill']] },
  { name: 'atlas', owner: 'acme', vis: 'private', hubs: ['private'], remotes: [['origin', 'acme/atlas'], ['org', 'acme-labs/atlas']] },
  { name: 'pebble', owner: 'octo', vis: 'public', hubs: ['public'], remotes: [['origin', 'octo/pebble']] },
  { name: 'drift', owner: 'octo', vis: 'private', hubs: ['private'], remotes: [['origin', 'octo/drift']] },
  { name: 'folio', owner: 'acme', vis: 'public', hubs: ['public'], remotes: [['origin', 'acme/folio']] },
  { name: 'spruce', owner: 'octo', vis: 'private', hubs: ['private'], remotes: [['origin', 'octo/spruce']] },
  { name: 'ember', owner: 'octo', vis: 'public', hubs: ['public'], remotes: [['origin', 'octo/ember']] },
  { name: 'orbit', owner: 'acme', vis: 'private', hubs: ['private'], remotes: [['origin', 'acme/orbit']] },
  { name: 'river', owner: 'octo', vis: 'public', hubs: ['public'], remotes: [['origin', 'octo/river']] },
  { name: 'canvas', owner: 'octo', vis: 'private', hubs: ['private'], remotes: [['origin', 'octo/canvas']] },
  { name: 'notebook', owner: null, vis: 'unknown', hubs: ['private'], remotes: [], local: true },
];

const REPOS = FAKE.map((f, i) => {
  const age = 400 + i * 3600 + (i % 3) * 86400;
  const remotes = (f.remotes || []).map(([name, slug]) => ({
    name,
    url: `git@github.com:${slug}.git`,
    visibility: name === 'public' || slug.endsWith('-public') ? 'public' : name === 'private' ? 'private' : undefined,
  }));
  const primary = remotes[0];
  const slug = primary ? primary.url.replace(/^git@github\.com:|\.git$/g, '') : null;
  return {
    path: f.local ? '/home/user/notes/notebook' : `/home/user/code/${f.name}`,
    name: f.name,
    host: f.local ? null : 'github.com',
    slug,
    avatar_login: f.owner || '',
    owner: f.owner === 'octo' ? 'personal' : f.owner ? 'organization' : 'unknown',
    visibility: f.vis,
    graph_hubs: f.hubs,
    connected: false,
    remotes,
    branch: i % 4 === 0 ? 'feat/demo' : 'main',
    last_commit: now - age + 30,
    last_push: f.local ? null : now - age,
    last_sync: f.local ? null : now - age + 10,
    last_push_remote: primary?.name || null,
    local_hooks_path: i === 2 ? '.husky/_' : null,
  };
});

function hashCode(s) {
  let h = 0;
  for (let i = 0; i < String(s).length; i++) h = (Math.imul(31, h) + String(s).charCodeAt(i)) | 0;
  return h;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [
  { ts: now - 20, source: 'hook:commit-msg', tab: 'commit', outcome: 'fixed', rules: ['strip_trailers'], messages: ['GitAssist [commit] removed 2 co-author/attribution line(s).'], repo: '/home/user/code/northwind', author: 'octo', agent: 'cursor', files: 4, additions: 62, deletions: 8 },
  { ts: now - 120, source: 'gh', tab: 'pr_create', outcome: 'clean', rules: [], messages: ['GitAssist [pr_create] title looks good.'], repo: '/home/user/code/northwind', author: 'octo', files: 4, additions: 62, deletions: 8 },
  { ts: now - 400, source: 'gh', tab: 'pr_create', outcome: 'blocked', rules: ['subject_max'], messages: ['GitAssist [pr_create] title is 91 chars; limit is 72. Shorten the title and retry.'], repo: '/home/user/code/harbor', author: 'octo', agent: 'claude' },
  { ts: now - 800, source: 'gh', tab: 'merge', outcome: 'clean', rules: [], messages: ['GitAssist [merge] squash message ok.'], repo: '/home/user/code/harbor', author: 'octo' },
  { ts: now - 5000, source: 'hook:pre-commit', tab: 'ignore', outcome: 'fixed', rules: ['ignore'], messages: ['GitAssist [ignore] left .env out of this commit (personal public repo rules).'], repo: '/home/user/code/cedar', author: 'octo', files: 1, additions: 0, deletions: 0 },
  { ts: now - 90000, source: 'setup', tab: '', outcome: 'fixed', rules: [], messages: ['Self-repair restored: git hooks.'], repo: '' },
];

function report() {
  return {
    ok: adapters.every((a) => ['current', 'not_detected'].includes(a.status)), turned_on: turnedOn, enabled: config.enabled, github_user: config.ignore.github_user,
    items: [
      { id: 'hooks', label: 'Commits & pushes', ok: turnedOn, state: turnedOn ? 'on' : 'off', summary: 'Every commit, merge and push is checked', details: ['/home/user/.local/share/gitassist/hooks'] },
      { id: 'shim', label: 'GitHub CLI', ok: true, state: turnedOn ? 'on' : 'off', summary: 'PRs, comments, reviews and issues are checked', details: ['zsh (login): uses GitAssist', 'bash (login): goes straight to gh'] },
      { id: 'autostart', label: 'Start at login', ok: true, state: 'on', summary: 'Runs quietly in the menu bar', details: [] },
      { id: 'repair', label: 'Fixes itself', ok: true, state: turnedOn ? 'on' : 'off', summary: 'Fixes anything another tool undoes', details: [] },
    ],
    adapters, repos: [],
    limits: ['Cloud agents run on remote servers.', 'Tools that call the GitHub API directly get rules as instructions only.'],
  };
}

const targetsByKey = {
  abc: {
    repo_path: '/home/user/code/northwind',
    default_target: 'personal',
    targets: [
      {
        id: 't1',
        label: 'personal',
        role: 'personal',
        remote_name: 'origin',
        url: 'git@github.com:octo/northwind.git',
        enabled: true,
        push_policy: 'manual',
        include_in_push_all: true,
        publish_filter: [],
        use_mirror: false,
        tabs: null,
        branches: null,
        checks: { enabled: false, on_fail: 'block', timeout_secs: 600, commands: [] },
      },
      {
        id: 't2',
        label: 'public',
        role: 'public',
        remote_name: 'public',
        url: 'git@github.com:octo/northwind-public.git',
        enabled: false,
        push_policy: 'with_all',
        include_in_push_all: false,
        publish_filter: ['.env'],
        use_mirror: true,
        tabs: null,
        branches: null,
        checks: { enabled: true, on_fail: 'warn', timeout_secs: 120, commands: [{ name: 'test', shell: 'cargo test', env: {} }] },
      },
    ],
  },
};

function preview({ config: cfg, tab, title, body }) {
  const strip = cfg.tabs[tab].strip_trailers ?? true;
  const lines = body.replace(/\r/g, '').split('\n');
  const kept = strip ? lines.filter((l) => !/co-authored-by|generated with|made with|^\s*\u{1F916}/iu.test(l)) : lines;
  const out = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const findings = [];
  if (kept.length !== lines.length) findings.push({ rule: 'strip_trailers', mode: 'fix', message: `GitAssist [${tab}] removed ${lines.length - kept.length} co-author/attribution line(s).` });
  const lim = cfg.tabs[tab].subject_max ?? TABS.find((t) => t.id === tab).defaults.subject_max;
  const subject = title ?? out.split('\n')[0];
  if (lim && lim.value && subject.length > lim.value) findings.push({ rule: 'subject_max', mode: lim.mode === 'fix' ? 'block' : lim.mode, message: `GitAssist [${tab}] subject is ${subject.length} chars; limit is ${lim.value}.` });
  return { title, body: out, findings, changed: out !== body };
}

const handlers = {
  get_state: () => ({ config: structuredClone(config), tabs: TABS }),
  save_config: (a) => { config = a.config; },
  preview,
  ignore_preview: ({ config: cfg, visibility, files }) => {
    const lists = [...cfg.ignore.every_repo, ...(visibility === 'private' ? cfg.ignore.private : cfg.ignore.public)];
    const hit = (f) => lists.some((p) => !p.startsWith('!') && new RegExp('(^|/)' + p.replace(/\./g, '\\.').replace(/\*/g, '[^/]*') + '$').test(f)) && !lists.some((p) => p.startsWith('!') && f.endsWith(p.slice(1)));
    return { scope: `personal ${visibility} repo`, patterns: lists, files: files.filter((f) => f.trim()).map((f) => [f, hit(f)]) };
  },
  detect_github_user: async () => { await sleep(500); return 'octo'; },
  instructions: () => '## Git and GitHub writing rules (managed by GitAssist)',
  health: async () => { await sleep(150); return report(); },
  turn_on: async () => { await sleep(900); turnedOn = true; return [{ step: 'hooks', ok: true, message: 'Every commit and push now goes through GitAssist.' }, { step: 'agents', ok: true, message: 'Set up Claude Code, Cursor.' }]; },
  install_step: async () => { await sleep(500); return 'ok'; },
  disable_autostart: async () => sleep(300),
  repair: async () => { await sleep(700); adapters.forEach((a) => a.status !== 'not_detected' && (a.status = 'current')); return ['agents']; },
  uninstall_all: async () => { await sleep(500); turnedOn = false; },
  adapter_plan: () => adapters[0],
  apply_adapter: async ({ id }) => { await sleep(600); if (id === 'codex') throw 'Codex settings did not stick; check the files are writable'; adapters.find((a) => a.id === id).status = 'current'; return 'current'; },
  remove_adapter: async ({ id }) => { await sleep(400); adapters.find((a) => a.id === id).status = 'not_applied'; return 'not_applied'; },
  activity: () => structuredClone(log),
  clear_activity: () => { log.length = 0; },
  repos_list: () => REPOS,
  repos_work_summaries: ({ pathsIn }) =>
    (pathsIn ?? []).map((path) => {
      const repo = REPOS.find((r) => r.path === path);
      const base = { ahead: 0, behind: 0, dirty: 0, staged: 0, additions: 0, deletions: 0, branch: repo?.branch || '', upstream: null, files: [] };
      if (path.endsWith('/northwind')) return [path, { ...base, ahead: 2, dirty: 1, additions: 12, deletions: 3, upstream: 'origin/feat/demo' }];
      if (path.endsWith('/notebook')) return [path, { ...base, behind: 1, upstream: 'origin/main' }];
      return [path, base];
    }),
  repos_discover: async () => { await sleep(400); return REPOS; },
  storage: () => ({ logs: 48213, backups: 1203400, backup_sets: 7, cache: 812 }),
  clear_storage: ({ what }) => ({ logs: what === 'logs' || what === 'all' ? 0 : 48213, backups: what === 'backups' || what === 'all' ? 0 : 1203400, backup_sets: what === 'backups' || what === 'all' ? 0 : 7, cache: 0 }),
  scan_repos: async () => { await sleep(400); return [{ path: '/home/user/code/lefthook-tool', local_hooks_path: '.lefthook', connected: false }]; },
  connect_repo: async () => sleep(300),
  disconnect_repo: async () => sleep(300),
  targets_get_by_key: ({ key }) => {
    if (!/^[0-9a-f]{1,16}$/.test(key ?? '')) throw 'invalid repo key';
    return targetsByKey[key] ? structuredClone(targetsByKey[key]) : null;
  },
  targets_get: ({ path }) => {
    const hit = Object.values(targetsByKey).find((d) => d.repo_path === path);
    return hit ? structuredClone(hit) : { repo_path: path, default_target: null, targets: [] };
  },
  targets_save: ({ path, data }) => {
    let key = Object.keys(targetsByKey).find((k) => targetsByKey[k].repo_path === path);
    if (!key) {
      key = Math.abs(hashCode(path)).toString(16).slice(0, 12);
    }
    const next = structuredClone(data);
    next.repo_path = path;
    targetsByKey[key] = next;
    return [];
  },
  targets_list_all: (args = {}) => {
    const pathsIn = args.pathsIn ?? args.paths_in;
    const want = Array.isArray(pathsIn) && pathsIn.length ? new Set(pathsIn) : null;
    return Object.entries(targetsByKey).flatMap(([repo_key, data]) => {
      if (want && !want.has(data.repo_path)) return [];
      return (data.targets ?? []).map((target) => ({
        repo_path: data.repo_path,
        repo_key,
        target: structuredClone(target),
      }));
    });
  },
  repo_work: () => ({
    ahead: 2, behind: 1, dirty: 0, staged: 0, additions: 4, deletions: 1,
    branch: 'feat/demo', upstream: 'origin/feat/demo', files: [],
  }),
  repo_work_remote: ({ remote, branch }) => ({
    remote, branch, ref_name: `${remote}/${branch}`, ahead: remote === 'origin' ? 2 : 0, behind: remote === 'public' ? 4 : 1,
  }),
  overrides_get: ({ path }) => ({ repo_path: path, tabs: {} }),
  overrides_save: () => {},
  overrides_clear_tab: () => {},
  job_start_publish: ({ path, which }) => {
    window.__lastPublish = { path, which };
    return { id: 'job-1', label: which, status: 'running' };
  },
  job_start_fix_all: () => ({ id: 'job-fix', label: 'Fix all', status: 'queued' }),
  job_start_apply: ({ id }) => ({ id: `job-apply-${id}`, label: `Apply ${id}`, status: 'queued' }),
  jobs_list: () => [],
  jobs_cancel: () => {},
  jobs_resume: () => {},
};

window.__TAURI__ = {
  core: {
    invoke: async (cmd, args) => {
      const h = handlers[cmd];
      if (!h) throw `mock: no handler for ${cmd}`;
      return structuredClone(await h(args ?? {}));
    },
  },
};
