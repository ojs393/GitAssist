<script>
  import { onMount } from 'svelte';
  import { api } from '../api.js';
  import { relativeTime } from '../diff.js';
  import Icon from '../ui/Icon.svelte';
  import PageHead from '../ui/PageHead.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import ActionButton from '../ui/ActionButton.svelte';

  let { tabs = [], onnavigate } = $props();
  let entries = $state([]);
  let error = $state('');
  let filter = $state('all');
  let query = $state('');
  let open = $state(-1);
  let view = $state('feed'); // feed | repos

  async function load() {
    try {
      entries = await api.activity(500);
      error = '';
    } catch (e) {
      error = String(e);
    }
  }
  onMount(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  });

  const SOURCES = {
    'hook:commit-msg': ['commit', 'Commit'],
    'hook:prepare-commit-msg': ['commit', 'Commit'],
    'hook:pre-commit': ['eye-off', 'Ignore'],
    'hook:post-commit': ['user', 'Author'],
    'hook:pre-push': ['login', 'Push'],
    gh: ['terminal', 'gh'],
    setup: ['wrench', 'Setup'],
  };
  const OUTCOME = { fixed: ['ok', 'wrench'], clean: ['ok', 'check'], warned: ['warn', 'alert'], blocked: ['bad', 'x'], error: ['bad', 'alert'], bypass: ['warn', 'shield-off'], passthrough: ['muted', 'check'] };
  const tabLabel = (id) => (id === 'ignore' ? 'Ignore' : tabs.find((t) => t.id === id)?.label ?? '');
  const repoName = (p) => (p ? p.split(/[\\/]/).filter(Boolean).pop() : '');
  const clean = (m) => m.replace(/^GitAssist \[[a-z_]+\] /, '');

  const WEEK = 7 * 24 * 3600;
  const since = $derived(Math.floor(Date.now() / 1000) - WEEK);

  /** Per-repo rollup from the activity log (last 7 days). */
  const byRepo = $derived.by(() => {
    const map = new Map();
    for (const e of entries) {
      if (!e.repo || (e.ts ?? 0) < since) continue;
      const name = repoName(e.repo) || e.repo;
      const row = map.get(e.repo) || {
        path: e.repo,
        name,
        fixed: 0,
        blocked: 0,
        warned: 0,
        clean: 0,
        total: 0,
        last: 0,
      };
      row.total += 1;
      row.last = Math.max(row.last, e.ts ?? 0);
      if (e.outcome === 'fixed') row.fixed += 1;
      else if (e.outcome === 'blocked') row.blocked += 1;
      else if (e.outcome === 'warned') row.warned += 1;
      else if (e.outcome === 'clean') row.clean += 1;
      map.set(e.repo, row);
    }
    return [...map.values()].sort((a, b) => b.total - a.total || b.last - a.last);
  });

  const weekTotals = $derived.by(() => {
    const rows = byRepo;
    return {
      repos: rows.length,
      fixed: rows.reduce((n, r) => n + r.fixed, 0),
      blocked: rows.reduce((n, r) => n + r.blocked, 0),
      warned: rows.reduce((n, r) => n + r.warned, 0),
      events: rows.reduce((n, r) => n + r.total, 0),
    };
  });

  const shown = $derived(
    entries.filter((e) => {
      if (filter === 'setup' && e.source !== 'setup') return false;
      if (!['all', 'setup'].includes(filter) && e.outcome !== filter) return false;
      const q = query.trim().toLowerCase();
      return !q || [e.repo, e.tab, e.source, ...e.messages].join(' ').toLowerCase().includes(q);
    }),
  );
</script>

<PageHead title="Activity" icon="activity" info="Local log of checks across every project. Open By repo for a 7-day rollup of fixes, blocks, and warnings.">
  {#snippet actions()}
    <button type="button" class="btn ghost sm" onclick={load}><Icon name="refresh" size={14} /> Refresh</button>
    <ActionButton run={async () => { await api.clearActivity(); await load(); }} label="Clear" kind="ghost" size="sm" icon="trash" doneLabel="Cleared" />
  {/snippet}
</PageHead>

<div class="toolbar">
  <Segmented size="sm" value={view} onchange={(v) => (view = v)}
    options={[{ id: 'feed', label: 'Feed', icon: 'activity' }, { id: 'repos', label: 'By repo', icon: 'folder' }]} />
  {#if view === 'feed'}
    <Segmented size="sm" value={filter} onchange={(f) => (filter = f)}
      options={[{ id: 'all', label: 'All' }, { id: 'fixed', label: 'Fixed' }, { id: 'blocked', label: 'Blocked' }, { id: 'warned', label: 'Warned' }, { id: 'error', label: 'Errors' }, { id: 'setup', label: 'Setup' }]} />
    <div class="search"><input bind:value={query} placeholder="Search repo or message" aria-label="Search activity" /></div>
  {/if}
</div>

{#if error}<div class="card error-card"><Icon name="alert" /> {error}</div>{/if}

{#if view === 'repos'}
  <section class="sheet velocity" aria-label="Seven day velocity">
    <div class="sheet-head">
      <div class="sheet-title"><Icon name="activity" size={14} /> Last 7 days</div>
      <span class="muted-2 small">{weekTotals.events} events · {weekTotals.repos} repos</span>
    </div>
    <div class="vel-stats">
      <div class="vel-stat"><strong>{weekTotals.fixed}</strong><span class="muted small">Fixed</span></div>
      <div class="vel-stat"><strong>{weekTotals.blocked}</strong><span class="muted small">Blocked</span></div>
      <div class="vel-stat"><strong>{weekTotals.warned}</strong><span class="muted small">Warned</span></div>
    </div>
    {#if !byRepo.length}
      <p class="muted small">No project activity in the last week yet. Commits and PRs show up here as GitAssist checks them.</p>
    {:else}
      <ul class="repo-vel">
        {#each byRepo as r}
          <li>
            <button type="button" class="repo-vel-row" onclick={() => onnavigate?.('repos', { repo: r.path, tab: 'work' })}>
              <span class="repo-vel-name">{r.name}</span>
              <span class="repo-vel-bits muted small">
                {#if r.fixed}<span class="ok">{r.fixed} fixed</span>{/if}
                {#if r.blocked}<span class="bad">{r.blocked} blocked</span>{/if}
                {#if r.warned}<span class="warn">{r.warned} warned</span>{/if}
                {#if r.clean}<span>{r.clean} clean</span>{/if}
              </span>
              <span class="muted-2 small">{r.last ? relativeTime(r.last) : ''}</span>
              <span class="go"><Icon name="chevron-right" size={14} /></span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{:else if !shown.length}
  <div class="empty"><Icon name="activity" size={28} /><p>{entries.length ? 'Nothing matches.' : 'Nothing yet. Make a commit and it shows up here.'}</p></div>
{:else}
  <ul class="log">
    {#each shown as e, i}
      {@const src = SOURCES[e.source] ?? ['info', e.source]}
      {@const oc = OUTCOME[e.outcome] ?? ['muted', 'info']}
      <li class:open={open === i}>
        <button class="log-row" onclick={() => (open = open === i ? -1 : i)}>
          <span class="log-icon {oc[0]}"><Icon name={oc[1]} size={15} /></span>
          <span class="log-src"><Icon name={src[0]} size={14} /> {src[1]}</span>
          <span class="log-main">
            <span class="log-msg">{e.messages.length ? clean(e.messages[0]) : e.outcome === 'clean' ? 'Passed all rules' : e.outcome}</span>
            <span class="log-meta">{[repoName(e.repo), tabLabel(e.tab)].filter(Boolean).join(' · ')}</span>
          </span>
          <span class="log-time" title={new Date(e.ts * 1000).toLocaleString()}>{relativeTime(e.ts)}</span>
          <span class="go"><Icon name={open === i ? 'chevron-up' : 'chevron'} size={14} /></span>
        </button>
        {#if open === i}
          <div class="log-detail">
            {#each e.messages.slice(1) as m}<p>{clean(m)}</p>{/each}
            {#if e.repo}
              <p class="mono small muted break">{e.repo}</p>
              <button type="button" class="btn ghost sm" onclick={() => onnavigate?.('repos', { repo: e.repo, tab: 'work' })}>
                Open repo <span class="go"><Icon name="chevron-right" size={13} /></span>
              </button>
            {/if}
            {#if e.body}<pre class="tpl">{e.body}</pre>{/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

<style>
  .velocity { margin-top: 0; }
  .vel-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    margin-bottom: 10px;
  }
  .vel-stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--panel-2);
  }
  .vel-stat strong { font-size: 16px; letter-spacing: -0.02em; }
  .repo-vel { list-style: none; margin: 0; padding: 0; }
  .repo-vel-row {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.4fr) auto 16px;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 8px 4px;
    border: 0;
    border-top: 1px solid var(--line-soft);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .repo-vel li:first-child .repo-vel-row { border-top: 0; }
  .repo-vel-row:hover { background: var(--accent-softer); }
  .repo-vel-name { font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .repo-vel-bits { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
  .repo-vel-bits .ok { color: var(--ok); }
  .repo-vel-bits .bad { color: var(--bad); }
  .repo-vel-bits .warn { color: var(--warn); }
  @media (max-width: 520px) {
    .repo-vel-row {
      grid-template-columns: minmax(0, 1fr) 16px;
      grid-template-areas:
        "name go"
        "bits bits"
        "time time";
    }
    .repo-vel-name { grid-area: name; }
    .repo-vel-bits { grid-area: bits; }
    .repo-vel-row > .muted-2 { grid-area: time; }
    .repo-vel-row > .go { grid-area: go; }
  }
</style>
