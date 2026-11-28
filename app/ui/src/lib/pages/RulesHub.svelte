<script>
  import { TAB_ICONS, LENGTH_PRESETS } from '../api.js';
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

  let wizardTab = $state(null);
  let picking = $state(false);

  const items = $derived(
    (children ?? [])
      .map((id) => tabs.find((t) => t.id === id))
      .filter(Boolean),
  );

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
    if (tc.strip_trailers === false) bits.push('Keep co-authors');
    else bits.push('Strip trailers');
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

  const onCount = $derived(items.filter((t) => tabConfig(t).enabled !== false).length);
</script>

<PageHead title={TITLE[groupId] ?? 'Rules'} icon={ICON[groupId] ?? 'file'} info={ABOUT[groupId]}>
  {#snippet actions()}
    <button type="button" class="btn ghost sm bare" onclick={() => (picking = true)} disabled={!items.length}>
      <Icon name="sparkle" size={13} /> Set up
    </button>
  {/snippet}
</PageHead>

<div class="hub-stats muted small">
  <span>{items.length} setups</span>
  <span aria-hidden="true">·</span>
  <span>{onCount} on</span>
  <span aria-hidden="true">·</span>
  <span>{items.length - onCount} off</span>
</div>

<div class="rules-hub-grid">
  {#each items as tab (tab.id)}
    {@const enabled = tabConfig(tab).enabled !== false}
    <button type="button" class="rules-hub-card" class:dim={!enabled} onclick={() => onopen?.(tab.id)}>
      <span class="hub-icon"><Icon name={TAB_ICONS[tab.id] ?? 'file'} size={16} /></span>
      <span class="hub-body">
        <strong>{tab.label}</strong>
        <span class="muted small">{cardSummary(tab)}</span>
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
  {/each}
</div>

{#if picking}
  <div class="pick-sheet sheet">
    <div class="sheet-head">
      <div class="sheet-title">Which setup?</div>
      <button type="button" class="icon-btn bare" aria-label="Close" onclick={() => (picking = false)}><Icon name="x" size={14} /></button>
    </div>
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
          <span class="muted-2 small">{cardSummary(tab)}</span>
        </button>
      {/each}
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
  .hub-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0 0 10px;
  }
  .rules-hub-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
    gap: 8px;
  }
  .rules-hub-card {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    min-height: 124px;
    padding: 12px;
    border: 0;
    border-radius: var(--radius);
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
  .pick-sheet { margin-top: 10px; }
  .pick-list { display: flex; flex-direction: column; gap: 2px; }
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
  .bare { border: 0 !important; box-shadow: none !important; }
  @media (max-width: 520px) {
    .rules-hub-grid { grid-template-columns: 1fr; }
    .rules-hub-card { min-height: 0; }
  }
</style>
