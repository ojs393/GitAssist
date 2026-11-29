<script>
  import { onMount } from 'svelte';
  import { api } from '../api.js';
  import { relativeTime } from '../diff.js';
  import Icon from '../ui/Icon.svelte';
  import PageHead from '../ui/PageHead.svelte';
  import ActionButton from '../ui/ActionButton.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import Card from '../ui/Card.svelte';

  let { agentId = '', tabs = [], onback, onnavigate } = $props();

  let report = $state(null);
  let entries = $state([]);
  let error = $state('');
  let prefs = $state({
    applyRules: true,
    stripCoauthors: true,
    shareActivity: true,
    allowNetwork: false,
  });

  const AGENT = {
    current: ['ok', 'On'],
    stale: ['warn', 'Stale'],
    not_applied: ['idle', 'Off'],
    not_detected: ['muted', 'Not found'],
  };

  const prefKey = $derived(`gitassist-agent-prefs:${agentId}`);

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(prefKey);
      if (raw) prefs = { ...prefs, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(prefKey, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }

  $effect(() => {
    prefs;
    if (agentId) savePrefs();
  });

  const adapter = $derived(report?.adapters?.find((a) => a.id === agentId) ?? null);
  const st = $derived(AGENT[adapter?.status] ?? ['muted', '—']);

  const repoName = (p) => (p ? p.split(/[\\/]/).filter(Boolean).pop() : '');
  const clean = (m) => String(m || '').replace(/^GitAssist \[[a-z_]+\] /, '');
  const tabLabel = (id) => tabs.find((t) => t.id === id)?.label ?? id;

  /** Activity that touched repos while this agent is installed — best-effort trail. */
  const trail = $derived(
    entries.filter((e) => e.repo || e.messages?.length).slice(0, 80),
  );

  const stats = $derived.by(() => {
    const week = Math.floor(Date.now() / 1000) - 7 * 24 * 3600;
    const recent = entries.filter((e) => (e.ts ?? 0) >= week);
    const byRepo = new Map();
    let fixed = 0;
    let blocked = 0;
    let warned = 0;
    for (const e of recent) {
      if (e.outcome === 'fixed') fixed += 1;
      else if (e.outcome === 'blocked') blocked += 1;
      else if (e.outcome === 'warned') warned += 1;
      if (e.repo) byRepo.set(e.repo, (byRepo.get(e.repo) || 0) + 1);
    }
    return {
      events: recent.length,
      fixed,
      blocked,
      warned,
      repos: byRepo.size,
      // Token/cost meters are owned by the agent app — we surface volume as a proxy.
      checks: recent.length,
      topRepos: [...byRepo.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([path, n]) => ({ path, name: repoName(path), n })),
    };
  });

  async function refresh() {
    try {
      const [h, act] = await Promise.all([api.health(false), api.activity(400)]);
      report = h;
      entries = act ?? [];
      error = '';
    } catch (e) {
      error = String(e);
    }
  }

  onMount(() => {
    loadPrefs();
    refresh();
  });

  $effect(() => {
    agentId;
    loadPrefs();
  });
</script>

<PageHead title={adapter?.name || agentId || 'Agent'} icon={'agent-' + (agentId || 'sparkle')} info="Rules GitAssist applies for this agent, recent checks, and local permissions.">
  {#snippet actions()}
    <button type="button" class="btn ghost sm" onclick={() => onback?.()}>
      <Icon name="chevron-left" size={13} /> Overview
    </button>
  {/snippet}
</PageHead>

{#if error}<div class="card error-card"><Icon name="alert" /> {error}</div>{/if}

{#if !adapter}
  <div class="loading"><span class="spinner"></span></div>
{:else}
  <section class="hero {adapter.status === 'current' ? 'ok' : adapter.status === 'stale' ? 'warn' : 'off'}" aria-label="Status">
    <div class="hero-icon"><Icon name={'agent-' + adapter.id} size={20} /></div>
    <div class="hero-text">
      <h1 class="agent-status-line">
        <span class="pill {st[0]}">{st[1]}</span>
      </h1>
      <p class="hero-meta">
        {#if adapter.status === 'current'}Rules applied on this machine.
        {:else if adapter.status === 'stale'}Out of date — Apply to refresh rule files.
        {:else if adapter.status === 'not_applied'}Detected but not applied yet.
        {:else}Not found on this Mac yet — installs when the agent appears.{/if}
      </p>
    </div>
    <div class="hero-actions">
      {#if adapter.status === 'current'}
        <ActionButton run={() => api.removeAdapter(adapter.id)} label="Remove" kind="ghost" size="sm" doneLabel="Ok" onresult={refresh} />
      {:else if adapter.status !== 'not_detected'}
        <ActionButton run={() => api.jobStartApply(adapter.id)} label="Apply" size="sm" doneLabel="Queued" onresult={refresh} go={true} />
      {/if}
      <button type="button" class="icon-btn bare" title="Refresh" aria-label="Refresh" onclick={refresh}><Icon name="refresh" size={14} /></button>
    </div>
  </section>

  <section class="sheet" aria-label="Seven day stats">
    <div class="sheet-title"><Icon name="activity" size={14} /> Last 7 days</div>
    <div class="agent-stats">
      <div class="agent-stat"><strong>{stats.checks}</strong><span class="muted small">Checks</span></div>
      <div class="agent-stat"><strong>{stats.fixed}</strong><span class="muted small">Fixed</span></div>
      <div class="agent-stat"><strong>{stats.blocked}</strong><span class="muted small">Blocked</span></div>
      <div class="agent-stat"><strong>{stats.repos}</strong><span class="muted small">Repos</span></div>
    </div>
    <p class="muted small footnote">
      Cost and token meters live in {adapter.name}. Here you see GitAssist check volume and where work landed.
    </p>
  </section>

  <div class="split even">
    <Card title="Permissions" icon="shield" info="What GitAssist is allowed to do for this agent on this machine.">
      <div class="field-row">
        <span class="field-label">Apply rule files</span>
        <Toggle small checked={prefs.applyRules} onchange={(v) => (prefs.applyRules = v)} label={prefs.applyRules ? 'On' : 'Off'} />
      </div>
      <div class="field-row">
        <span class="field-label">Strip agent co-authors</span>
        <Toggle small checked={prefs.stripCoauthors} onchange={(v) => (prefs.stripCoauthors = v)} label={prefs.stripCoauthors ? 'On' : 'Off'} />
      </div>
      <div class="field-row">
        <span class="field-label">Show in Activity</span>
        <Toggle small checked={prefs.shareActivity} onchange={(v) => (prefs.shareActivity = v)} label={prefs.shareActivity ? 'On' : 'Off'} />
      </div>
      <div class="field-row">
        <span class="field-label">Network probes</span>
        <Toggle small checked={prefs.allowNetwork} onchange={(v) => (prefs.allowNetwork = v)} label={prefs.allowNetwork ? 'On' : 'Off'} />
      </div>
      <p class="muted-2 small">Profile and logins for {adapter.name} stay in that app. GitAssist only writes the rule files listed below.</p>
    </Card>

    <Card title="Rules & files" icon="file" info="Files GitAssist manages for this agent.">
      {#if adapter.files?.length}
        <ul class="file-list">
          {#each adapter.files as f}
            <li class="mono small break">{f}</li>
          {/each}
        </ul>
      {:else}
        <p class="muted small">No managed files yet.</p>
      {/if}
      {#if adapter.manual?.length}
        <p class="muted small" style="margin-top:8px">Manual steps</p>
        <ol class="file-list">
          {#each adapter.manual as m}<li class="small">{m}</li>{/each}
        </ol>
      {/if}
      {#if adapter.limits?.length}
        <p class="muted small" style="margin-top:8px">Limits</p>
        <ul class="file-list">
          {#each adapter.limits as l}<li class="small">{l}</li>{/each}
        </ul>
      {/if}
    </Card>
  </div>

  {#if stats.topRepos.length}
    <section class="sheet">
      <div class="sheet-title"><Icon name="folder" size={14} /> Where it worked</div>
      <ul class="repo-vel">
        {#each stats.topRepos as r}
          <li>
            <button type="button" class="repo-vel-row" onclick={() => onnavigate?.('repos', { repo: r.path, tab: 'work' })}>
              <span class="repo-vel-name">{r.name}</span>
              <span class="muted small">{r.n} checks</span>
              <span class="go"><Icon name="chevron-right" size={14} /></span>
            </button>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="sheet">
    <div class="sheet-head">
      <div class="sheet-title"><Icon name="commit" size={14} /> Recent checks</div>
      <button type="button" class="btn ghost sm" onclick={() => onnavigate?.('activity')}>Activity</button>
    </div>
    {#if !trail.length}
      <p class="muted small">No activity yet. Commits and pushes show up here as GitAssist checks them.</p>
    {:else}
      <ul class="log compact">
        {#each trail.slice(0, 24) as e}
          <li>
            <button type="button" class="log-row" onclick={() => e.repo && onnavigate?.('repos', { repo: e.repo, tab: 'work' })}>
              <span class="log-main">
                <span class="log-msg">{e.messages?.length ? clean(e.messages[0]) : e.outcome}</span>
                <span class="log-meta">{[repoName(e.repo), tabLabel(e.tab), e.outcome].filter(Boolean).join(' · ')}</span>
              </span>
              <span class="log-time">{e.ts ? relativeTime(e.ts) : ''}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  /* Name lives only in PageHead — hero shows status, not a second title. */
  .agent-status-line {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 15px;
    font-weight: 680;
  }
  .agent-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    margin: 8px 0;
  }
  .agent-stat {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    border-radius: 10px;
    background: var(--panel-2);
  }
  .agent-stat strong { font-size: 16px; letter-spacing: -0.02em; }
  .field-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 6px 0;
    border-top: 1px solid var(--line-soft);
  }
  .field-row:first-of-type { border-top: 0; }
  .field-label { font-size: 12.5px; font-weight: 560; }
  .file-list {
    margin: 0;
    padding-left: 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .repo-vel { list-style: none; margin: 0; padding: 0; }
  .repo-vel-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 16px;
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
  .log.compact { list-style: none; margin: 0; padding: 0; }
  .log.compact .log-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    width: 100%;
    padding: 7px 2px;
    border: 0;
    border-top: 1px solid var(--line-soft);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .log.compact li:first-child .log-row { border-top: 0; }
  .log-main { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .log-msg { font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .log-meta { font-size: 11px; color: var(--muted); }
  .log-time { font-size: 11px; color: var(--muted-2); white-space: nowrap; }
  @media (max-width: 520px) {
    .agent-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
</style>
