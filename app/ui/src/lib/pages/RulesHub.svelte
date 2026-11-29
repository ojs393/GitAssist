<script>
  import { onMount } from 'svelte';
  import { TAB_ICONS, LENGTH_PRESETS, api } from '../api.js';
  import { relativeTime } from '../diff.js';
  import Icon from '../ui/Icon.svelte';
  import PageHead from '../ui/PageHead.svelte';
  import RulesSetupWizard from './RulesSetupWizard.svelte';

  let {
    config = $bindable(),
    groupId = 'commits',
    tabs = [],
    children = [],
    onopen,
  } = $props();

  const ABOUT = {
    commits: 'Machine-wide defaults for every commit, docs commit, and merge. Open a card to edit rules, modes, and preview.',
    prs: 'Machine-wide defaults for new PRs, updates, comments, reviews, and issues. Open a card to edit rules and preview.',
  };

  const TITLE = {
    commits: 'Commits',
    prs: 'Pull requests',
  };

  const ICON = {
    commits: 'commit',
    prs: 'pr',
  };

  const WHAT = {
    commit: 'Every git commit on this machine — typed by you or any agent.',
    docs_commit: 'Commits where every changed file matches docs patterns (README, docs/, *.md).',
    merge: 'Merge and squash commits, plus the subject and body of gh pr merge.',
    pr_create: 'Title and description of new pull requests (gh pr create).',
    pr_update: 'Edits to an existing pull request (gh pr edit).',
    pr_comment: 'PR comments and review replies (gh pr comment / review --comment).',
    review: 'Approve and request-changes text (gh pr review).',
    issue: 'Issue titles, descriptions, and comments (gh issue create / edit / comment).',
  };

  let wizardTab = $state(null);
  let picking = $state(false);
  let activity = $state([]);
  let actError = $state('');
  /** @type {Record<string, 'recent' | 'repo' | 'outcome'>} */
  let sortBy = $state({});
  /** @type {Record<string, boolean>} */
  let expanded = $state({});

  const items = $derived(
    (children ?? [])
      .map((id) => tabs.find((t) => t.id === id))
      .filter(Boolean),
  );

  const cols = $derived(Math.max(1, items.length));

  function tabConfig(tab) {
    return config.tabs?.[tab.id] ?? {};
  }

  function ruleOf(tab, key) {
    const tc = tabConfig(tab);
    return tc[key] ?? tab.defaults?.[key];
  }

  function modeLabel(mode) {
    if (mode === 'fix') return 'Fix';
    if (mode === 'block') return 'Block';
    if (mode === 'off') return 'Off';
    return 'Warn';
  }

  function lengthPreset(tab) {
    const tc = tabConfig(tab);
    const presets = tab.commit_message ? LENGTH_PRESETS.commit : LENGTH_PRESETS.markdown;
    return presets.find((p) =>
      Object.entries(p.rules).every(([k, [v]]) => {
        const rule = tc[k] ?? tab.defaults?.[k];
        return (rule?.value ?? 0) === v;
      }),
    );
  }

  function cardSummary(tab) {
    const tc = tabConfig(tab);
    if (tc.enabled === false) return 'Checks off for this setup';
    const hit = lengthPreset(tab);
    const bits = [];
    if (hit) bits.push(hit.label);
    else bits.push('Custom length');
    const conv = ruleOf(tab, 'conventional');
    if (conv?.value === 'required') bits.push('Conventional required');
    else if (conv?.value === 'preferred') bits.push('Conventional preferred');
    if (tc.managed_table) bits.push('Change table');
    if (tab.commit_message) {
      if (tc.strip_trailers === false) bits.push('Keep co-authors');
      else bits.push('Strip trailers');
    }
    return bits.join(' · ');
  }

  function detailLines(tab) {
    const tc = tabConfig(tab);
    if (tc.enabled === false) {
      return ['Not applied until you turn it back on.'];
    }
    const lines = [];
    const subject = ruleOf(tab, 'subject_max');
    const body = ruleOf(tab, 'body_max');
    const wrap = ruleOf(tab, 'wrap');
    const growth = ruleOf(tab, 'growth_max');
    if (subject?.value) lines.push(`Title ≤ ${subject.value} · ${modeLabel(subject.mode)}`);
    if (body?.value) lines.push(`Body ≤ ${body.value} · ${modeLabel(body.mode)}`);
    if (wrap?.value) lines.push(`Wrap ${wrap.value} · ${modeLabel(wrap.mode)}`);
    if (growth?.value) lines.push(`Growth ≤ ${growth.value} · ${modeLabel(growth.mode)}`);
    const conv = ruleOf(tab, 'conventional');
    if (conv && conv.value !== 'off') lines.push(`Conventional · ${modeLabel(conv.mode)}`);
    if (tab.commit_message) {
      lines.push(tc.strip_trailers === false ? 'Keeps co-author / agent trailers' : 'Strips co-author / agent trailers');
    }
    if (Object.keys(tc).length) lines.push('Has saved overrides');
    else lines.push('Using machine defaults');
    return lines.slice(0, 4);
  }

  function isCustomized(tab) {
    return Object.keys(tabConfig(tab)).length > 0;
  }

  function cleanMsg(m) {
    return String(m || '').replace(/^GitAssist \[[a-z_]+\] /, '');
  }

  function repoName(p) {
    return p ? String(p).split(/[\\/]/).filter(Boolean).pop() : '';
  }

  function outcomeMeta(outcome) {
    if (outcome === 'blocked' || outcome === 'error') return ['bad', 'x'];
    if (outcome === 'fixed') return ['ok', 'wrench'];
    if (outcome === 'warned') return ['warn', 'alert'];
    return ['ok', 'check'];
  }

  /**
   * Lower number = higher priority when sorting by outcome.
   * Tweak this map to decide what operators should see first under each setup.
   */
  function outcomePriority(outcome) {
    // TODO(you): adjust priorities for your workflow
    const order = { blocked: 0, error: 1, fixed: 2, warned: 3, clean: 4 };
    return order[outcome] ?? 9;
  }

  /** Rank activity for a setup card: recent | outcome | repo. */
  function rankActivity(a, b, mode) {
    if (mode === 'repo') {
      const an = repoName(a.repo).toLowerCase();
      const bn = repoName(b.repo).toLowerCase();
      if (an !== bn) return an.localeCompare(bn);
    }
    if (mode === 'outcome') {
      const ao = outcomePriority(a.outcome);
      const bo = outcomePriority(b.outcome);
      if (ao !== bo) return ao - bo;
    }
    return (b.ts ?? 0) - (a.ts ?? 0);
  }

  function activityFor(tabId) {
    const mode = sortBy[tabId] || 'recent';
    return activity
      .filter((e) => e.tab === tabId)
      .slice()
      .sort((a, b) => rankActivity(a, b, mode))
      .slice(0, expanded[tabId] ? 12 : 4);
  }

  function activityCount(tabId) {
    return activity.filter((e) => e.tab === tabId).length;
  }

  function cycleSort(tabId) {
    const cur = sortBy[tabId] || 'recent';
    const next = cur === 'recent' ? 'outcome' : cur === 'outcome' ? 'repo' : 'recent';
    sortBy = { ...sortBy, [tabId]: next };
  }

  function sortLabel(tabId) {
    const cur = sortBy[tabId] || 'recent';
    if (cur === 'outcome') return 'By outcome';
    if (cur === 'repo') return 'By repo';
    return 'Newest';
  }

  async function loadActivity() {
    try {
      activity = (await api.activity(200)) ?? [];
      actError = '';
    } catch (e) {
      actError = String(e);
      activity = activity ?? [];
    }
  }

  onMount(() => {
    loadActivity();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') loadActivity();
    }, 8000);
    return () => clearInterval(t);
  });
</script>

<PageHead title={TITLE[groupId] ?? 'Rules'} icon={ICON[groupId] ?? 'file'} info={ABOUT[groupId]}>
  {#snippet actions()}
    <button type="button" class="btn ghost sm bare" onclick={() => (picking = true)} disabled={!items.length}>
      <Icon name="sparkle" size={13} /> Set up
    </button>
  {/snippet}
</PageHead>

{#if actError}<p class="small bad">{actError}</p>{/if}

<div class="rules-hub-grid" style="--hub-cols: {cols}">
  {#each items as tab (tab.id)}
    {@const enabled = tabConfig(tab).enabled !== false}
    {@const rows = activityFor(tab.id)}
    {@const total = activityCount(tab.id)}
    <article class="hub-col">
      <button type="button" class="rules-hub-card" class:dim={!enabled} onclick={() => onopen?.(tab.id)}>
        <span class="hub-icon"><Icon name={TAB_ICONS[tab.id] ?? 'file'} size={16} /></span>
        <span class="hub-body">
          <strong>{tab.label}</strong>
          <span class="hub-what muted small">{WHAT[tab.id] ?? cardSummary(tab)}</span>
          <span class="muted-2 small">{cardSummary(tab)}</span>
          <ul class="hub-details">
            {#each detailLines(tab) as line}
              <li class="muted-2 small">{line}</li>
            {/each}
          </ul>
        </span>
        <span class="hub-side">
          <span class="pill {enabled ? 'ok' : 'idle'}">{enabled ? 'On' : 'Off'}</span>
          {#if isCustomized(tab)}
            <span class="pill idle">Custom</span>
          {/if}
          <span class="go"><Icon name="chevron-right" size={14} /></span>
        </span>
      </button>

      <div class="hub-activity">
        <div class="hub-act-head">
          <span class="hub-act-title"><Icon name="activity" size={12} /> Recent</span>
          <div class="hub-act-tools">
            <button type="button" class="link-text small" onclick={() => cycleSort(tab.id)} title="Change sort">
              {sortLabel(tab.id)}
            </button>
            {#if total > 4}
              <button
                type="button"
                class="link-text small"
                onclick={() => (expanded = { ...expanded, [tab.id]: !expanded[tab.id] })}
              >
                {expanded[tab.id] ? 'Less' : `All ${total}`}
              </button>
            {/if}
          </div>
        </div>
        {#if rows.length}
          <ul class="hub-act-list">
            {#each rows as e, i (e.ts + '-' + i)}
              {@const meta = outcomeMeta(e.outcome)}
              <li>
                <button
                  type="button"
                  class="hub-act-row"
                  onclick={() => onopen?.(tab.id)}
                  title={cleanMsg(e.messages?.[0] || e.outcome)}
                >
                  <span class="pill {meta[0]} tight"><Icon name={meta[1]} size={10} /></span>
                  <span class="hub-act-main">
                    <span class="hub-act-msg">{cleanMsg(e.messages?.[0] || e.outcome)}</span>
                    <span class="muted-2 small">
                      {[repoName(e.repo), relativeTime(e.ts)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="muted-2 small hub-act-empty">No checks yet for this setup.</p>
        {/if}
      </div>
    </article>
  {/each}
</div>

{#if picking}
  <div class="modal-backdrop pick-backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && (picking = false)}>
    <div class="modal" role="dialog" aria-modal="true" aria-label="Which setup?">
      <header class="modal-head">
        <h2>Which setup?</h2>
        <button type="button" class="icon-btn" aria-label="Close" onclick={() => (picking = false)}><Icon name="x" size={16} /></button>
      </header>
      <div class="modal-body">
        <div class="pick-list">
          {#each items as tab (tab.id + '-pick')}
            <button
              type="button"
              class="pick-row"
              onclick={() => {
                picking = false;
                wizardTab = tab;
              }}
            >
              <strong>{tab.label}</strong>
              <span class="muted small">{WHAT[tab.id] ?? ''}</span>
              <span class="muted-2 small">{cardSummary(tab)}</span>
            </button>
          {/each}
        </div>
      </div>
    </div>
  </div>
{/if}

<RulesSetupWizard
  open={!!wizardTab}
  tab={wizardTab}
  bind:config
  onclose={() => (wizardTab = null)}
  ondone={() => {
    wizardTab = null;
  }}
/>

<style>
  .rules-hub-grid {
    display: grid;
    grid-template-columns: repeat(var(--hub-cols, 3), minmax(0, 1fr));
    gap: 10px;
    width: 100%;
    align-items: stretch;
  }
  .hub-col {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }
  .rules-hub-card {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    flex: 1 0 auto;
    min-height: 148px;
    padding: 12px;
    border: 0;
    border-radius: var(--radius) var(--radius) 0 0;
    background: var(--panel);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .rules-hub-card:hover { background: var(--accent-softer); }
  .rules-hub-card.dim { opacity: 0.72; }
  .hub-icon {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    background: var(--panel-3);
    color: var(--fg);
    flex: none;
  }
  .hub-body {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }
  .hub-body strong {
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hub-what {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    line-height: 1.35;
  }
  .hub-details {
    list-style: none;
    margin: 4px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .hub-side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    flex: none;
  }
  .hub-side .go { color: var(--muted-2); }
  .rules-hub-card:hover .go { color: var(--accent); }

  .hub-activity {
    background: var(--panel-2);
    border-radius: 0 0 var(--radius) var(--radius);
    padding: 8px 10px 10px;
    border-top: 1px solid var(--line-soft);
    min-height: 96px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .hub-act-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .hub-act-title {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--muted);
  }
  .hub-act-tools {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  .hub-act-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .hub-act-row {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    width: 100%;
    padding: 6px 4px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .hub-act-row:hover { background: var(--accent-softer); }
  .hub-act-main {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1;
  }
  .hub-act-msg {
    font-size: 12px;
    font-weight: 550;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hub-act-empty { margin: 4px 0 0; }
  :global(.pill.tight) {
    padding: 2px 5px;
    min-width: 0;
  }

  .pick-list { display: flex; flex-direction: column; gap: 2px; }
  .pick-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: 10px 8px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    font: inherit;
  }
  .pick-row:hover { background: var(--accent-softer); }
  .bare { border: 0 !important; box-shadow: none !important; }

  @media (max-width: 1100px) {
    .rules-hub-grid {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
    }
  }
  @media (max-width: 720px) {
    .rules-hub-grid { grid-template-columns: 1fr 1fr; }
    .rules-hub-card { min-height: 0; border-radius: var(--radius) var(--radius) 0 0; }
  }
  @media (max-width: 520px) {
    .rules-hub-grid { grid-template-columns: 1fr; }
  }
</style>
