<script>
  import { onMount } from 'svelte';
  import { api, NAV, TAB_ICONS, PAGES, RULES_HUBS, hubForTab } from './lib/api.js';
  import Icon from './lib/ui/Icon.svelte';
  import logo from './assets/logo.png';
  import Toggle from './lib/ui/Toggle.svelte';
  import Overview from './lib/pages/Overview.svelte';
  import Rules from './lib/pages/Rules.svelte';
  import RulesHub from './lib/pages/RulesHub.svelte';
  import Ignore from './lib/pages/Ignore.svelte';
  import Settings from './lib/pages/Settings.svelte';
  import Branches from './lib/pages/Branches.svelte';
  import Repos from './lib/pages/Repos.svelte';
  import Activity from './lib/pages/Activity.svelte';
  import LocalDetail from './lib/pages/LocalDetail.svelte';
  import DestinationDetail from './lib/pages/DestinationDetail.svelte';
  import AgentDetail from './lib/pages/AgentDetail.svelte';
  import { parseDestinationHash } from './lib/topology/destinationId.js';

  function parseAgentHash(hash) {
    const m = /^agent\/([^/]+)$/.exec(hash || '');
    return m ? { agentId: decodeURIComponent(m[1]) } : null;
  }

  let config = $state(null);
  let tabs = $state([]);
  let loadError = $state('');
  let saveState = $state('');
  let lastSaved = '';
  let timer;
  let flight = false;
  let again = false;
  let repoList = $state([]);
  let focusPath = $state(null);
  let focusTab = $state('work');
  /** Optional Repos list filter from Destinations hubs (public | private). */
  let focusFilter = $state(null);
  /** phone | narrow | desktop — layout + density hooks for every screen size. */
  let device = $state('desktop');

  // A section is a top-level page or one rules tab (`gitassist-app --section commit`).
  let section = $state(window.__GITASSIST_SECTION__ || location.hash.slice(1) || 'overview');
  $effect(() => history.replaceState(null, '', '#' + section));

  function routeOf(section) {
    if (section === 'local') return { kind: 'local' };
    const d = parseDestinationHash(section);
    if (d) return { kind: 'destination', ...d };
    const a = parseAgentHash(section);
    if (a) return { kind: 'agent', ...a };
    return { kind: 'section', id: section || 'overview' };
  }

  const route = $derived(routeOf(section));

  function syncDevice() {
    const w = window.innerWidth;
    device = w <= 520 ? 'phone' : w <= 860 ? 'narrow' : 'desktop';
    document.documentElement.dataset.device = device;
  }

  onMount(() => {
    const onHash = () => (section = location.hash.slice(1) || 'overview');
    window.addEventListener('hashchange', onHash);
    syncDevice();
    window.addEventListener('resize', syncDevice);
    load();
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('resize', syncDevice);
    };
  });

  async function load() {
    try {
      const s = await api.state();
      config = s.config;
      tabs = s.tabs;
      lastSaved = JSON.stringify(s.config);
      repoList = await api.repos().catch(() => []);
    } catch (e) {
      loadError = String(e);
    }
  }

  // One save at a time. lastSaved is the last write that landed. A failed
  // correction stays visible: the pill says Not saved until the live config
  // matches disk or a later write succeeds.
  async function flushSave() {
    if (!config) return;
    if (flight) {
      again = true;
      return;
    }
    const snapshot = JSON.stringify(config);
    if (snapshot === lastSaved) {
      again = false;
      if (saveState === 'saving' || saveState.startsWith('error:')) saveState = '';
      return;
    }
    flight = true;
    again = false;
    saveState = 'saving';
    try {
      await api.save(JSON.parse(snapshot));
      lastSaved = snapshot;
      let pending = JSON.stringify(config);
      while (pending !== lastSaved) {
        const attempt = pending;
        try {
          await api.save(JSON.parse(attempt));
        } catch (e) {
          const latest = JSON.stringify(config);
          if (latest === lastSaved) {
            saveState = '';
            return;
          }
          if (latest !== attempt) {
            pending = latest;
            continue;
          }
          saveState = 'error:' + e;
          return;
        }
        lastSaved = attempt;
        pending = JSON.stringify(config);
      }
      saveState = 'saved';
      setTimeout(() => saveState === 'saved' && (saveState = ''), 1800);
    } catch (e) {
      const now = config ? JSON.stringify(config) : snapshot;
      if (now === lastSaved) {
        if (saveState === 'saving') saveState = '';
      } else if (now !== snapshot) {
        again = true;
      } else {
        saveState = 'error:' + e;
      }
    } finally {
      flight = false;
      if (again) {
        again = false;
        await flushSave();
      }
    }
  }

  $effect(() => {
    if (!config) return;
    const snapshot = JSON.stringify(config);
    clearTimeout(timer);
    if (snapshot === lastSaved) {
      if (!flight && (saveState === 'saving' || saveState.startsWith('error:'))) saveState = '';
      return;
    }
    saveState = 'saving';
    timer = setTimeout(flushSave, 450);
  });

  const tabById = (id) => tabs.find((t) => t.id === id);
  const activeGroup = $derived(NAV.find((n) => n.id === section || n.children?.includes(section))?.id);
  const activeNav = $derived(NAV.find((n) => n.id === activeGroup));
  const repoSiblings = $derived(activeGroup === 'repogroup' ? activeNav?.children ?? [] : []);

  function go(id, opts = {}) {
    if (opts.repo) {
      focusPath = opts.repo;
      focusTab = opts.tab || 'work';
      focusFilter = null;
    } else if (opts.filter) {
      focusFilter = opts.filter;
      focusPath = null;
    } else if (id !== 'repos') {
      focusPath = null;
      focusFilter = null;
    }
    section = id;
  }

  function goNav(item) {
    // Commits / PRs: always return to the hub overview (not stay on a detail child).
    if (item.id === 'commits' || item.id === 'prs') {
      go(item.id);
      return;
    }
    if (item.children?.includes(section)) return;
    go(item.target ?? item.id);
  }

  function openRepo(path, tab = 'work') {
    go('repos', { repo: path, tab });
  }
</script>

<div class="app" data-device={device}>
  <header class="topbar">
    <div class="brand"><img src={logo} alt="" width="22" height="22" /><span>GitAssist</span></div>
    <nav class="nav" aria-label="Main">
      {#each NAV as item}
        <button
          type="button"
          class="nav-btn"
          class:active={activeGroup === item.id}
          onclick={() => goNav(item)}
        >
          <Icon name={item.icon} size={16} /><span class="label">{item.label}</span>
        </button>
      {/each}
    </nav>
    <div class="top-right">
      {#if saveState === 'saving'}<span class="save-pill"><span class="spinner sm"></span>Saving</span>
      {:else if saveState === 'saved'}<span class="save-pill ok"><Icon name="check" size={13} />Saved</span>
      {:else if saveState.startsWith('error:')}<span class="save-pill bad" title={saveState.slice(6)}><Icon name="alert" size={13} />Not saved</span>{/if}
      {#if config}
        <Toggle checked={config.enabled} onchange={(v) => (config.enabled = v)} label={config.enabled ? 'On' : 'Paused'} />
      {/if}
    </div>
  </header>

  <main class="content">
    <div class="page">
      {#if loadError}
        <div class="card error-card"><Icon name="alert" /> Settings could not be loaded: {loadError}</div>
      {:else if !config}
        <div class="loading"><span class="spinner"></span></div>
      {:else}
        {#if repoSiblings.length > 1}
          <div class="tab-bar page-tabs">
            <div class="subtabs">
              {#each repoSiblings as id}
                {@const t = PAGES[id]}
                {#if t}
                  <button type="button" class:active={section === id} onclick={() => go(id)}>
                    <Icon name={t.icon} size={13} /> {t.label}
                  </button>
                {/if}
              {/each}
            </div>
          </div>
        {/if}
        {#if route.kind === 'local'}
          <LocalDetail bind:config {tabs} onnavigate={go} onback={() => go('overview')} />
        {:else if route.kind === 'destination'}
          {#key `${route.repoKey}/${route.targetId}`}
            <DestinationDetail repoKey={route.repoKey} targetId={route.targetId} onback={() => go('overview')} />
          {/key}
        {:else if route.kind === 'agent'}
          {#key route.agentId}
            <AgentDetail agentId={route.agentId} {tabs} onnavigate={go} onback={() => go('overview')} />
          {/key}
        {:else if section === 'overview'}
          <Overview bind:config onnavigate={go} />
        {:else if section === 'ignore'}
          <Ignore bind:config />
        {:else if section === 'settings' || section === 'defaults'}
          <Settings bind:config />
        {:else if section === 'branches'}
          <Branches bind:config />
        {:else if section === 'repos'}
          <Repos
            {focusPath}
            {focusTab}
            {focusFilter}
            bind:globalConfig={config}
            {tabs}
            onnavigate={go}
            onclearFocus={() => {
              focusPath = null;
              focusFilter = null;
            }}
          />
        {:else if section === 'activity'}
          <Activity {tabs} onnavigate={go} />
        {:else if section === 'commits' || section === 'prs'}
          <RulesHub
            bind:config
            groupId={section}
            {tabs}
            children={RULES_HUBS[section]?.children ?? []}
            onopen={(id) => go(id)}
          />
        {:else if tabById(section)}
          {#key section}
            <Rules
              bind:config
              tab={tabById(section)}
              siblings={[]}
              {tabs}
              onselect={go}
              hubId={hubForTab(section)}
              onback={() => go(hubForTab(section) || 'overview')}
              repoOptions={repoList}
              appliesPath=""
              onapplies={(path) => {
                if (!path) return;
                const tab = NAV.find((n) => n.id === 'commits')?.children?.includes(section)
                  ? 'commit'
                  : NAV.find((n) => n.id === 'prs')?.children?.includes(section)
                    ? 'pr_create'
                    : 'work';
                openRepo(path, section && (section.startsWith('pr') || section === 'review' || section === 'issue') ? (section === 'pr_update' || section === 'pr_comment' || section === 'review' || section === 'issue' ? section : 'pr_create') : (['commit', 'docs_commit', 'merge'].includes(section) ? section : tab));
              }}
            />
          {/key}
        {:else}
          <Overview bind:config onnavigate={go} />
        {/if}
      {/if}
    </div>
  </main>
</div>
