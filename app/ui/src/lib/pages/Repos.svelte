<script>
  import { onMount } from 'svelte';
  import { api } from '../api.js';
  import { relativeTime } from '../diff.js';
  import Icon from '../ui/Icon.svelte';
  import Info from '../ui/Info.svelte';
  import Card from '../ui/Card.svelte';
  import PageHead from '../ui/PageHead.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import ActionButton from '../ui/ActionButton.svelte';
  import RepoAvatar from '../ui/RepoAvatar.svelte';
  import RepoDetail from './RepoDetail.svelte';

  let { focusPath = null, focusTab = 'work', focusFilter = null, onclearFocus, onnavigate, globalConfig = $bindable(), tabs = [] } = $props();
  let repos = $state(null);
  let error = $state('');
  let query = $state('');
  let filter = $state('all');
  let folder = $state('');
  let scanned = $state(false);
  let selected = $state(null);
  let detailTab = $state('work');

  $effect(() => {
    if (focusFilter === 'public' || focusFilter === 'private') filter = focusFilter;
  });

  async function load() {
    try {
      repos = await api.repos();
      if (!repos.length && !scanned) await find();
      applyFocus();
    } catch (e) {
      error = String(e);
    }
  }
  async function find(root) {
    scanned = true;
    repos = await api.discoverRepos(root);
    applyFocus();
  }
  function applyFocus() {
    if (!focusPath || !repos) return;
    const hit = repos.find((r) => r.path === focusPath);
    if (hit) {
      selected = hit;
      detailTab = focusTab || 'work';
    }
  }
  $effect(() => {
    focusPath;
    focusTab;
    applyFocus();
  });
  onMount(load);

  /** Soft UI cap so huge indexes stay scrollable without freezing the list. */
  const REPOS_PAGE_LIMIT = 100;
  const OWNER = { personal: 'Personal', organization: 'Organization', unknown: 'Local' };
  const VIS = { public: ['eye', 'Public'], private: ['lock', 'Private'], unknown: ['circle', ''] };
  const latest = (r) => Math.max(r.last_commit ?? 0, r.last_push ?? 0, r.last_sync ?? 0);
  const remotesOf = (r) => (Array.isArray(r?.remotes) ? r.remotes : []);
  /** One row per GitHub slug (newest activity wins); path-only locals stay unique. */
  function dedupeRepos(list) {
    const byKey = new Map();
    for (const r of list || []) {
      const key = String(r.slug || r.path || '').toLowerCase();
      if (!key) continue;
      const prev = byKey.get(key);
      if (!prev || latest(r) >= latest(prev)) byKey.set(key, r);
    }
    return [...byKey.values()].sort((a, b) => latest(b) - latest(a));
  }
  const filtered = $derived(
    dedupeRepos(repos ?? []).filter((r) => {
      if (filter === 'github' && !r.slug) return false;
      if (filter === 'local' && r.slug) return false;
      if (filter === 'hooks' && !r.local_hooks_path) return false;
      if (filter === 'public' && r.visibility !== 'public') return false;
      if (filter === 'private' && r.visibility !== 'private') return false;
      const q = query.trim().toLowerCase();
      if (!q) return true;
      const hay = [r.name, r.slug, r.branch, ...remotesOf(r).map((x) => x.url)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    }),
  );
  const shown = $derived(filtered.slice(0, REPOS_PAGE_LIMIT));
  const truncated = $derived(filtered.length > shown.length);
</script>

{#if selected}
  <RepoDetail
    repo={selected}
    initialTab={detailTab}
    bind:globalConfig
    {tabs}
    {onnavigate}
    onback={() => {
      selected = null;
      onclearFocus?.();
    }}
  />
{:else}

<PageHead title="Repos" icon="layers" info="Local repos GitAssist has seen, remotes, and publish targets. Use Search below, or open Look in another folder for Desktop/Documents." />

{#if error}<div class="card error-card"><Icon name="alert" /> {error}</div>{/if}

{#if !repos}
  <div class="loading"><span class="spinner"></span></div>
{:else}
  <div class="toolbar">
    <Segmented size="sm" value={filter} onchange={(f) => (filter = f)}
      options={[
        { id: 'all', label: 'All' },
        { id: 'public', label: 'Public', icon: 'eye' },
        { id: 'private', label: 'Private', icon: 'lock' },
        { id: 'github', label: 'Remote', icon: 'upload' },
        { id: 'local', label: 'Local', icon: 'folder' },
        { id: 'hooks', label: 'Hooks', icon: 'link' },
      ]} />
    <div class="search"><input bind:value={query} placeholder="Search name, remote or branch" aria-label="Search repos" /></div>
  </div>

  {#if truncated}
    <p class="muted small truncate-note">Showing {shown.length} of {filtered.length}. Narrow the search to see the rest.</p>
  {/if}

  {#if !shown.length}
    <div class="sheet empty"><Icon name="folder" size={26} /><p>{repos.length ? 'Nothing matches.' : 'No repos found yet. Commit in a repo, or choose a folder below.'}</p></div>
  {:else}
    <div class="repo-grid fill">
      {#each shown as r (r.path)}
        {@const own = OWNER[r.owner] ?? OWNER.unknown}
        {@const hubs = Array.isArray(r.graph_hubs) && r.graph_hubs.length ? r.graph_hubs : (r.visibility === 'public' || r.visibility === 'private' ? [r.visibility] : [])}
        <div class="repo-card-wrap" class:has-link={r.local_hooks_path && !r.connected}>
          <div class="repo-card-actions">
            <Info align="right">
              <p class="small"><strong>{own}</strong>{latest(r) ? ` · ${relativeTime(latest(r))}` : ''}</p>
              <p class="mono small break">{r.path}</p>
              {#each remotesOf(r) as m}<p class="mono small break">{m.name}: {m.url}</p>{/each}
              {#if r.local_hooks_path && !r.connected}
                <p class="small">Own hooks (Husky/lefthook). <strong>Use GitAssist</strong> points git at GitAssist so commits are checked.</p>
              {/if}
            </Info>
          </div>
          <button type="button" class="repo-card" onclick={() => (selected = r)}>
            <RepoAvatar login={r.avatar_login || (r.slug ? String(r.slug).split('/')[0] : '') || ''} owner={r.owner || 'unknown'} size={36} src={r.app_icon || ''} />
            <span class="repo-card-body">
              <span class="repo-card-title">
                <strong>{r.name}</strong>
                {#each hubs as hub}
                  {@const vis = VIS[hub] ?? VIS.unknown}
                  {#if vis[1]}
                    <span class="repo-vis pill {hub === 'public' ? 'warn' : hub === 'private' ? 'ok' : ''}"><Icon name={vis[0]} size={11} /> {vis[1]}</span>
                  {/if}
                {/each}
              </span>
              <span class="muted-2 small">{r.slug ? `${r.host === 'github.com' ? '' : r.host + ' · '}${r.slug}` : 'No remote'} · {own}</span>
              <span class="muted small">{r.branch || '—'} · {r.last_push ? relativeTime(r.last_push) : r.last_commit ? relativeTime(r.last_commit) : '—'}</span>
            </span>
            <span class="go"><Icon name="chevron-right" size={14} /></span>
          </button>
          {#if r.local_hooks_path && !r.connected}
            <div class="repo-card-foot">
              <span class="muted small">Own hooks — not checked yet</span>
              <ActionButton
                run={async () => { await api.connectRepo(r.path); repos = await api.repos(); }}
                label="Use GitAssist"
                size="sm"
                doneLabel="Linked"
                go={true}
              />
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  <Card title="Look in another folder" icon="folder" info="Desktop, Documents, and Downloads are only searched when you choose them — macOS asks once, then GitAssist remembers. Leave blank and Search to rescan usual work folders." quiet collapsible collapsed={true}>
    <div class="row">
      <input class="grow-input" bind:value={folder} placeholder="For example ~/Desktop or ~/Documents/code" />
      <ActionButton run={() => find(folder.trim() || undefined)} label="Search" kind="ghost" size="sm" doneLabel="Done" />
    </div>
  </Card>
{/if}
{/if}

<style>
  .truncate-note { margin: 0 0 8px; }
</style>
