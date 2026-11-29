<script>
  import { onMount } from 'svelte';
  import { api } from '../api.js';
  import Icon from '../ui/Icon.svelte';
  import Info from '../ui/Info.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import ActionButton from '../ui/ActionButton.svelte';
  import RunsPanel from '../ui/RunsPanel.svelte';
  import Modal from '../ui/Modal.svelte';
  import NeedsAttention from '../ui/NeedsAttention.svelte';
  import Setup from './Setup.svelte';
  import TopologyGraph from '../topology/TopologyGraph.svelte';
  import AddDestination from '../topology/AddDestination.svelte';
  import { encodeDestinationId } from '../topology/destinationId.js';
  import { enqueueTargetsWriteForRepo } from '../topology/targetsWriteQueue.js';
  import { isDestinationsGraphRepo, dedupeGraphRepos, takeRecentGraphRepos, expandReposForGraph, GRAPH_REPO_LIMIT } from '../topology/graphRepos.js';
  import { buildAttentionAlerts } from '../needsAttention.js';

  let { config = $bindable(), onnavigate } = $props();
  let report = $state(null);
  let repoList = $state([]);
  let destNodes = $state([]);
  let graphRepos = $state([]);
  let error = $state('');
  let topoError = $state('');
  let checkedAt = $state(null);
  let wizard = $state(false);
  let syncing = $state(false);
  let picking = $state(false);
  let addOpen = $state(false);
  let addRepo = $state(null);
  let addExisting = $state([]);
  let agentDetail = $state(null);
  /** Setup item shown in the View popup from Needs attention. */
  let setupDetail = $state(null);

  const inflightPause = new Set();
  let loadGen = 0;
  // Bumped after a pause save so a targets list that started earlier cannot
  // paint the pre-save enabled flag back onto the graph.
  let pauseGen = 0;

  function message(e) {
    return String(e).replace(/^Error: /, '');
  }

  function visibilityOf(role) {
    if (role === 'public') return 'public';
    if (role === 'personal' || role === 'organization') return 'private';
    return undefined;
  }

  function mineRepos(repos) {
    const user = config?.ignore?.github_user || '';
    return takeRecentGraphRepos(
      dedupeGraphRepos((repos ?? []).filter((r) => isDestinationsGraphRepo(r, user))),
      GRAPH_REPO_LIMIT,
    );
  }

  async function loadDestinations(repos) {
    const gen = ++loadGen;
    const seenPause = pauseGen;
    const graphable = mineRepos(repos);
    // Only probe targets/sync for repos that belong on the graph — avoids
    // macOS permission prompts inside Downloads/Cemu dependency trees.
    const paths = graphable.map((r) => r.path).filter(Boolean);
    if (!paths.length) {
      destNodes = [];
      topoError = '';
      rebuildGraphRepos(graphable, []);
      return;
    }
    let rows = [];
    try {
      rows = (await api.targetsListAll(paths)) ?? [];
      if (gen !== loadGen || seenPause !== pauseGen) return;
      topoError = '';
    } catch (e) {
      if (gen !== loadGen) return;
      topoError = message(e);
      rebuildGraphRepos(graphable, destNodes);
      return;
    }
    const prevById = new Map(destNodes.map((n) => [n.id, n]));
    const repoPaths = new Set(rows.map((row) => row.repo_path).filter(Boolean));
    const multi = repoPaths.size > 1;
    destNodes = rows
      .filter((row) => row?.repo_key && row.target?.id)
      .map((row) => {
        const t = row.target;
        const id = encodeDestinationId(row.repo_key, t.id);
        const prev = prevById.get(id);
        const label = (t.label || t.remote_name || 'Destination').trim() || 'Destination';
        const repo = (repos ?? []).find((r) => r.path === row.repo_path);
        const who = repo?.name || name(row.repo_path);
        return {
          id,
          label: multi && who ? `${who} · ${label}` : label,
          paused: inflightPause.has(id) ? !!prev?.paused : !t.enabled,
          visibility: visibilityOf(t.role),
          ahead: prev?.ahead,
          behind: prev?.behind,
          repoPath: row.repo_path,
          repoKey: row.repo_key,
          targetId: t.id,
          remote: t.remote_name || '',
        };
      });
    void fillSync(gen, graphable, destNodes);
    rebuildGraphRepos(graphable, destNodes);
  }

  function rebuildGraphRepos(repos, nodes) {
    const pausedByPath = new Map();
    for (const n of nodes ?? []) {
      if (!n.repoPath) continue;
      if (n.paused) pausedByPath.set(n.repoPath, true);
      else if (!pausedByPath.has(n.repoPath)) pausedByPath.set(n.repoPath, false);
    }
    // Accept a full list or an already-mined slice — mineRepos is idempotent.
    const list = expandReposForGraph(mineRepos(repos));
    graphRepos = list.map((r) => ({
      id: `repo:${r.path}:${r.visibility || 'private'}`,
      label: r.name || name(r.path),
      path: r.path,
      visibility: r.visibility === 'public' || r.visibility === 'private' ? r.visibility : 'private',
      avatarLogin: r.avatar_login || (r.slug ? String(r.slug).split('/')[0] : '') || '',
      appIcon: r.app_icon || '',
      owner: r.owner || 'unknown',
      slug: r.slug || '',
      paused: !!pausedByPath.get(r.path),
      ahead: undefined,
      behind: undefined,
    }));
  }

  async function fillSync(gen, repos, nodes) {
    const branchByPath = new Map();
    for (const r of repos ?? []) {
      const branch = String(r?.branch || '').trim();
      if (r?.path && branch) branchByPath.set(r.path, branch);
    }
    const missing = [...new Set(nodes.map((n) => n.repoPath).filter((p) => p && !branchByPath.get(p)))];
    await Promise.all(
      missing.map(async (path) => {
        try {
          const work = await api.repoWork(path);
          const branch = String(work?.branch || '').trim();
          if (branch) branchByPath.set(path, branch);
        } catch {
          // Sync counts are best-effort. The node still draws.
        }
      }),
    );
    if (gen !== loadGen) return;
    await Promise.all(
      nodes.map(async (node) => {
        const remote = String(node.remote || '').trim();
        const branch = branchByPath.get(node.repoPath) || '';
        if (!remote || !branch) return;
        try {
          const sync = await api.repoWorkRemote(node.repoPath, remote, branch);
          if (gen !== loadGen) return;
          const ahead = Number(sync?.ahead) || 0;
          const behind = Number(sync?.behind) || 0;
          destNodes = destNodes.map((n) => (n.id === node.id ? { ...n, ahead, behind } : n));
        } catch {
          // A missing remote tip should not blank the graph.
        }
      }),
    );
  }

  async function refresh() {
    try {
      if (!report) report = await api.health(false);
      const [h, list] = await Promise.all([api.health(true), api.repos().catch(() => [])]);
      report = h;
      repoList = list ?? [];
      checkedAt = new Date();
      error = '';
      if (!report.turned_on && !sessionStorage.getItem('setup-shown')) {
        sessionStorage.setItem('setup-shown', '1');
        wizard = true;
      }
      await loadDestinations(repoList);
      if (!repoList.length) graphRepos = [];
    } catch (e) {
      error = message(e);
    }
  }
  onMount(refresh);

  const ITEM_ICONS = { hooks: 'commit', shim: 'terminal', autostart: 'login', repair: 'wrench', config: 'file' };
  const STATE = { on: ['ok', 'On'], off: ['idle', 'Off'], attention: ['bad', 'Fix'], not_needed: ['muted', '—'] };
  const AGENT = { current: ['ok', 'On'], stale: ['warn', 'Stale'], not_applied: ['idle', 'Off'], not_detected: ['muted', '—'] };

  const installed = $derived(report?.adapters.filter((a) => a.status !== 'not_detected') ?? []);
  /** Open triage queues — separate from Status (Elevar pattern: only render when non-empty). */
  const attentionAlerts = $derived(buildAttentionAlerts(report));
  const githubUser = $derived(
    String(config?.ignore?.github_user || report?.github_user || '').trim(),
  );
  const statusTone = $derived(
    !report?.turned_on ? 'off' : !config.enabled ? 'paused' : 'ok',
  );
  const statusTitle = $derived(
    !report?.turned_on ? 'Off' : !config.enabled ? 'Paused' : 'Working',
  );
  const statusMeta = $derived(
    !report?.turned_on
      ? 'Set up once — works in every repo.'
      : !config.enabled
        ? 'Checks paused until you turn them back on.'
        : `Commits, pushes, PRs and issues checked${installed.length ? ` · ${installed.length} agents` : ''}.`,
  );
  function timeGreeting(user) {
    const h = new Date().getHours();
    const hi = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    return user ? `${hi}, ${user}` : hi;
  }
  const name = (p) => p.split(/[\\/]/).filter(Boolean).pop();

  async function fixAll() {
    const snap = report;
    if (!snap) return;
    const plan = {
      connect: snap.repos.filter((x) => !x.connected).map((r) => r.path),
      adapters: snap.adapters.filter((x) => x.status !== 'current' && x.status !== 'not_detected').map((a) => a.id),
      installs: snap.items.filter((x) => x.state === 'attention').map((i) => i.id),
    };
    await api.jobStartFixAll(plan);
  }

  const itemOn = (i) => i.state === 'on';
  const itemToggleable = (i) => i.id !== 'config' && i.state !== 'not_needed';

  async function setItem(i, on) {
    // Optimistic UI so the switch doesn't snap back while the install runs.
    if (report) {
      report = {
        ...report,
        items: report.items.map((x) => (x.id === i.id ? { ...x, state: on ? 'on' : 'off' } : x)),
      };
    }
    try {
      if (i.id === 'repair') {
        config.auto_repair = on;
      } else if (on) {
        await api.install(i.id);
      } else if (i.id === 'autostart') {
        await api.disableAutostart();
      } else {
        await api.uninstallStep(i.id);
      }
    } catch (e) {
      error = message(e);
    }
    await refresh();
  }

  /** Full check: repair hooks/shim/login, re-apply drifted agents, probe every shell. */
  async function syncAll() {
    syncing = true;
    try {
      await api.repair();
      const h = await api.health(true);
      report = h;
      const stale = (h.adapters ?? []).filter((a) => a.status === 'stale' || a.status === 'not_applied');
      for (const a of stale) {
        await api.jobStartApply(a.id);
      }
      const broken = (h.items ?? []).filter((i) => i.state === 'attention').map((i) => i.id);
      for (const id of broken) {
        if (id === 'config') continue;
        await api.install(id).catch(() => {});
      }
      await refresh();
    } finally {
      syncing = false;
    }
  }

  async function togglePause(id) {
    const node = destNodes.find((d) => d.id === id);
    if (!node?.repoPath || !node.targetId) return;
    const path = node.repoPath;
    const targetId = node.targetId;
    const nextPaused = !node.paused;
    inflightPause.add(id);
    destNodes = destNodes.map((n) => (n.id === id ? { ...n, paused: nextPaused } : n));
    rebuildGraphRepos(repoList, destNodes);
    try {
      await enqueueTargetsWriteForRepo({ path, key: node.repoKey }, async () => {
        const doc = await api.targetsGet(path);
        const targets = doc?.targets ?? [];
        if (!targets.some((t) => t.id === targetId)) throw new Error('This destination is not in the repo.');
        const next = {
          ...(doc ?? {}),
          repo_path: path,
          targets: targets.map((t) => (t.id === targetId ? { ...t, enabled: !nextPaused } : t)),
        };
        await api.targetsSave(path, next);
      });
      pauseGen += 1;
      destNodes = destNodes.map((n) => (n.id === id ? { ...n, paused: nextPaused } : n));
      rebuildGraphRepos(repoList, destNodes);
    } catch (e) {
      destNodes = destNodes.map((n) => (n.id === id && n.paused === nextPaused ? { ...n, paused: !nextPaused } : n));
      rebuildGraphRepos(repoList, destNodes);
      error = message(e);
    } finally {
      inflightPause.delete(id);
    }
  }

  function startAdd() {
    if (!repoList.length) return;
    if (repoList.length === 1) openAdd(repoList[0]);
    else picking = true;
  }

  async function openAdd(repo) {
    picking = false;
    try {
      const doc = await api.targetsGet(repo.path);
      addRepo = repo;
      addExisting = doc?.targets ?? [];
      addOpen = true;
    } catch (e) {
      error = message(e);
    }
  }

  async function saveAdded(created) {
    const repo = addRepo;
    if (!repo?.path) throw new Error('Pick a repo first.');
    const knownKey = destNodes.find((n) => n.repoPath === repo.path)?.repoKey;
    await enqueueTargetsWriteForRepo({ path: repo.path, key: knownKey }, async () => {
      const fresh = await api.targetsGet(repo.path);
      const next = {
        ...(fresh ?? {}),
        repo_path: repo.path,
        default_target: fresh?.default_target ?? null,
        targets: [...(fresh?.targets ?? []), ...created],
      };
      await api.targetsSave(repo.path, next);
    });
    await loadDestinations(repoList);
  }
</script>

<Setup open={wizard} bind:config {report} onclose={() => (wizard = false)} ondone={() => { wizard = false; refresh(); }} />

{#if error}<div class="card error-card"><Icon name="alert" /> {error}</div>{/if}

{#if !report}
  <div class="loading"><span class="spinner"></span></div>
{:else}
  {#if attentionAlerts.length}
    <NeedsAttention
      alerts={attentionAlerts}
      {onnavigate}
      onfix={async (id) => { await api.install(id); }}
      onapply={async (id) => { await api.jobStartApply(id); }}
      onconnect={async (path) => { await api.connectRepo(path); }}
      onpopup={(item) => {
        if (item.popup === 'agent' && item.popupId) {
          agentDetail = report.adapters.find((a) => a.id === item.popupId) ?? null;
        } else if (item.popup === 'info' && item.popupId) {
          setupDetail = report.items.find((i) => i.id === item.popupId) ?? null;
        }
      }}
      onrefresh={refresh}
      onfixall={fixAll}
    />
  {/if}

  <section class="hero status-hero {statusTone}">
    <div class="hero-icon"><Icon name={statusTone === 'ok' ? 'shield-check' : 'shield-off'} size={20} stroke={1.6} /></div>
    <div class="hero-text">
      <span class="hero-kicker">Status</span>
      <h1>{statusTitle}</h1>
      <p class="hero-greet">{timeGreeting(githubUser)}</p>
      <p class="hero-meta">{statusMeta}</p>
    </div>
    <div class="hero-actions">
      {#if !report.turned_on}
        <button type="button" class="btn primary sm bare" onclick={() => (wizard = true)}><Icon name="rocket" size={13} /> Set up <span class="go"><Icon name="chevron-right" size={13} /></span></button>
      {:else}
        <button type="button" class="btn ghost sm bare" onclick={() => onnavigate?.('activity')}><Icon name="activity" size={13} /> Activity</button>
      {/if}
      <button type="button" class="icon-btn bare" title="Check again" aria-label="Check again" onclick={refresh}><Icon name="refresh" size={14} /></button>
    </div>
  </section>

  {#if report.turned_on}
    <section class="status-bar sheet">
      {#each report.items as i}
        {@const st = STATE[i.state]}
        <div class="status-cell">
          <span class="status-icon {st[0]}"><Icon name={ITEM_ICONS[i.id] ?? 'info'} size={13} /></span>
          <div class="status-label">{i.label}</div>
          <div class="status-controls">
            {#if i.state === 'attention'}
              <ActionButton run={() => api.install(i.id)} label="Fix" size="sm" doneLabel="On" onresult={refresh} />
            {/if}
            {#if itemToggleable(i)}
              <Toggle small checked={itemOn(i)} label={itemOn(i) ? 'On' : 'Off'} onchange={(v) => setItem(i, v)} />
            {:else}
              <span class="status-state {st[0]}">{st[1]}</span>
            {/if}
            <Info align="right"><p>{i.summary}</p>{#each i.details as d}<p class="small muted">{d}</p>{/each}</Info>
          </div>
        </div>
      {/each}
    </section>
  {/if}

  <section class="sheet topo-stage" aria-label="Destinations">
    <div class="sheet-head">
      <div class="sheet-title"><Icon name="layers" size={14} /> Destinations</div>
      <div class="sheet-head-actions">
        {#if topoError}<span class="bad small">{topoError}</span>{/if}
        <button type="button" class="btn ghost sm" onclick={startAdd} disabled={!repoList.length}>
          <Icon name="plus" size={13} /> Add
        </button>
      </div>
    </div>
    {#if !repoList.length}
      <p class="muted small topo-hint">No repos yet. Commit somewhere or open Repos to find them.</p>
    {:else if !destNodes.length}
      <p class="muted small topo-hint">
        {graphRepos.length} repos on the graph.
        <button type="button" class="link-text" onclick={startAdd}>Add</button>
        a publish destination from a git remote when you need one.
      </p>
    {/if}
    <div class="topo-canvas" class:tall={graphRepos.length > 8}>
      <TopologyGraph
        mode="repos"
        repos={graphRepos}
        destinations={destNodes}
        onlocalclick={() => onnavigate('local')}
        onnodeclick={(_id, node) => {
          if (node?.path) onnavigate('repos', { repo: node.path, tab: 'work' });
        }}
        onhubclick={(vis) => onnavigate('repos', { filter: vis === 'public' ? 'public' : 'private' })}
        onedgepause={togglePause}
      />
    </div>
  </section>

  <details class="sheet agents-fold" open>
    <summary class="sheet-head">
      <div class="sheet-title"><Icon name="sparkle" size={14} /> Agents</div>
      <span class="muted-2 small">{installed.length}/{report.adapters.length}</span>
    </summary>
    <div class="agents-sync">
      <ActionButton run={syncAll} label={syncing ? 'Syncing' : 'Sync'} icon="refresh" size="sm" kind="ghost" doneLabel="Synced" onresult={refresh} disabled={syncing} />
    </div>
    <ul class="agent-rows compact">
      {#each report.adapters as a}
        {@const st = AGENT[a.status]}
        <li class="agent-row" class:dim={a.status === 'not_detected'}>
          <span class="agent-glyph"><Icon name={'agent-' + a.id} size={13} /></span>
          <span class="agent-name">{a.name}</span>
          <span class="info-slot">
            {#if a.manual.length}<Info align="right"><p><strong>{a.name}</strong></p>{#each a.manual as m}<p>{m}</p>{/each}</Info>{/if}
          </span>
          <span class="pill {st[0]}">{st[1]}</span>
          <span class="agent-action">
            {#if a.status === 'current'}
              <ActionButton run={() => api.removeAdapter(a.id)} label="Remove" kind="ghost" size="sm" doneLabel="Ok" onresult={refresh} />
            {:else if a.status === 'not_detected'}
              <span class="muted-2 small">Auto</span>
            {:else}
              <ActionButton run={() => api.jobStartApply(a.id)} label="Apply" size="sm" doneLabel="Queued" onresult={refresh} go={true} />
            {/if}
            <button type="button" class="icon-btn sm" title="View {a.name} details" aria-label="View {a.name} details" onclick={() => (agentDetail = a)}>
              <Icon name="chevron-right" size={14} />
            </button>
          </span>
        </li>
      {:else}
        <li class="agent-row muted">None found</li>
      {/each}
    </ul>
    <p class="muted-2 small footnote">Sync repairs hooks, PATH, login, and every agent rule file, then re-checks shells.</p>
  </details>

  <div class="sheet runs-strip">
    <RunsPanel {onnavigate} />
  </div>

  {#if checkedAt}<p class="checked muted-2">Checked {checkedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · <button class="link-text" onclick={() => (wizard = true)}>Setup again</button></p>{/if}
{/if}

<Modal open={picking} onclose={() => (picking = false)} title="Which repo?">
  <p class="muted small">Pick a repo, then choose remotes that are not destinations yet.</p>
  <div class="pick-list">
    {#each repoList as r (r.path)}
      <button type="button" class="pick-row" onclick={() => openAdd(r)}>
        <strong>{r.name || name(r.path)}</strong>
        <span class="muted-2 small">{r.slug || r.path}</span>
      </button>
    {/each}
  </div>
</Modal>

<AddDestination
  open={addOpen}
  repo={addRepo}
  existingTargets={addExisting}
  onsave={saveAdded}
  onclose={() => (addOpen = false)}
/>

<Modal open={!!agentDetail} onclose={() => (agentDetail = null)} title={agentDetail?.name || 'Agent'}>
  {#if agentDetail}
    {@const st = AGENT[agentDetail.status] ?? ['muted', '—']}
    <div class="agent-detail">
      <div class="agent-detail-status">
        <span class="agent-glyph"><Icon name={'agent-' + agentDetail.id} size={16} /></span>
        <span class="pill {st[0]}">{st[1]}</span>
      </div>
      {#if agentDetail.files?.length}
        <p class="muted small">Files GitAssist manages</p>
        <ul class="agent-detail-list">
          {#each agentDetail.files as f}<li class="mono small break">{f}</li>{/each}
        </ul>
      {/if}
      {#if agentDetail.manual?.length}
        <p class="muted small">Manual steps</p>
        <ol class="agent-detail-list">
          {#each agentDetail.manual as m}<li class="small">{m}</li>{/each}
        </ol>
      {/if}
      {#if agentDetail.limits?.length}
        <p class="muted small">Limits</p>
        <ul class="agent-detail-list">
          {#each agentDetail.limits as l}<li class="small">{l}</li>{/each}
        </ul>
      {/if}
      {#if !agentDetail.files?.length && !agentDetail.manual?.length && !agentDetail.limits?.length}
        <p class="muted small">No extra details for this agent yet.</p>
      {/if}
      <div class="agent-detail-actions">
        {#if agentDetail.status === 'current'}
          <ActionButton run={() => api.removeAdapter(agentDetail.id)} label="Remove" kind="ghost" size="sm" doneLabel="Ok" onresult={() => { agentDetail = null; refresh(); }} />
        {:else if agentDetail.status !== 'not_detected'}
          <ActionButton run={() => api.jobStartApply(agentDetail.id)} label="Apply" size="sm" doneLabel="Queued" onresult={() => { agentDetail = null; refresh(); }} go={true} />
        {/if}
      </div>
    </div>
  {/if}
</Modal>

<Modal open={!!setupDetail} onclose={() => (setupDetail = null)} title={setupDetail?.label || 'Setup'}>
  {#if setupDetail}
    <div class="agent-detail">
      <p>{setupDetail.summary}</p>
      {#each setupDetail.details ?? [] as d}
        <p class="small muted">{d}</p>
      {/each}
      <div class="agent-detail-actions">
        {#if setupDetail.state === 'attention'}
          <ActionButton run={() => api.install(setupDetail.id)} label="Fix" size="sm" doneLabel="On" onresult={() => { setupDetail = null; refresh(); }} />
        {/if}
        <button type="button" class="btn ghost sm" onclick={() => { setupDetail = null; onnavigate?.('settings'); }}>
          Open settings <span class="go"><Icon name="chevron-right" size={12} /></span>
        </button>
      </div>
    </div>
  {/if}
</Modal>

<style>
  .topo-stage { display: flex; flex-direction: column; gap: 6px; }
  .topo-hint { margin: 0; }
  .topo-canvas {
    position: relative;
    height: clamp(280px, 52vh, 680px);
    min-height: 260px;
    margin: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: var(--panel-2);
    overflow: hidden;
  }
  .topo-canvas.tall {
    height: clamp(320px, 58vh, 760px);
    min-height: 300px;
  }
  @media (max-width: 720px) {
    .topo-canvas,
    .topo-canvas.tall {
      height: clamp(280px, 46vh, 440px);
      min-height: 260px;
    }
  }
  @media (max-width: 480px) {
    .topo-canvas,
    .topo-canvas.tall {
      height: clamp(300px, 48vh, 400px);
      min-height: 280px;
    }
  }
  .agent-action {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    justify-self: end;
  }
  .icon-btn.sm {
    width: 26px;
    height: 26px;
  }
  .runs-strip {
    padding: 0;
    overflow: hidden;
    max-height: 220px;
    margin-bottom: 8px;
  }
  .runs-strip :global(.runs-panel) {
    display: flex;
    flex-direction: column;
    max-height: 220px;
    min-height: 0;
    padding: 10px 12px;
  }
  .runs-strip :global(.runs-scroll) {
    min-height: 0;
    overflow-y: auto;
  }
  .agents-fold > summary { cursor: pointer; list-style: none; }
  .agents-fold > summary::-webkit-details-marker { display: none; }
  .agents-sync { display: flex; justify-content: flex-end; margin-bottom: 6px; }
  .agent-detail-actions {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  @media (max-width: 520px) {
    .agents-sync {
      display: block;
      width: 100%;
      margin-bottom: 8px;
    }
    .agents-sync :global(.action) {
      display: block;
      width: 100%;
    }
    .agents-sync :global(.btn) {
      width: 100%;
    }
    .agent-action {
      justify-self: stretch;
      width: 100%;
      gap: 6px;
    }
    .agent-action :global(.action) {
      flex: 1 1 auto;
      width: 100%;
      align-items: stretch;
    }
    .agent-action :global(.btn) {
      width: 100%;
    }
    .agent-detail-actions {
      flex-direction: column;
    }
    .agent-detail-actions :global(.action),
    .agent-detail-actions :global(.btn) {
      width: 100%;
    }
  }
  .pick-list { display: flex; flex-direction: column; gap: 2px; margin-top: 0.75rem; }
  .pick-row {
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 100%;
    padding: 10px 6px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    font: inherit;
  }
  .pick-row:hover { background: var(--accent-softer); }
  .pick-row strong { font-size: 12.5px; }
  .agent-detail { display: flex; flex-direction: column; gap: 10px; }
  .agent-detail-status { display: flex; align-items: center; gap: 10px; }
  .agent-detail-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
  .agent-detail-list:not(ol) { list-style: disc; }
  .agent-detail-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
</style>
