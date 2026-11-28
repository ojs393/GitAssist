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
    commits: 'Defaults for every commit, docs commit, and merge on this machine. Open one to edit, or set it up step by step.',
    prs: 'Defaults for new PRs, updates, comments, reviews, and issues. Open one to edit, or set it up step by step.',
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

  /**
   * TODO(user): pick the one-line summary shown on each hub card.
   * This shapes how quickly someone can tell setups apart without opening them.
   * Consider: length preset name, enabled/off, conventional prefix, or a short custom label.
   */
  function cardSummary(tab) {
    const tc = config.tabs?.[tab.id] ?? {};
    if (tc.enabled === false) return 'Off';
    const presets = tab.commit_message ? LENGTH_PRESETS.commit : LENGTH_PRESETS.markdown;
    const hit = presets.find((p) =>
      Object.entries(p.rules).every(([k, [v]]) => {
        const rule = tc[k] ?? tab.defaults?.[k];
        return (rule?.value ?? 0) === v;
      }),
    );
    const bits = [];
    if (hit) bits.push(hit.label);
    else bits.push('Custom');
    const conv = tc.conventional ?? tab.defaults?.conventional;
    if (conv?.value === 'required') bits.push('feat:/fix:');
    if (tc.managed_table) bits.push('Change table');
    if (tc.strip_trailers === false) bits.push('Keep co-authors');
    return bits.join(' · ');
  }

  function isCustomized(tab) {
    const tc = config.tabs?.[tab.id] ?? {};
    return Object.keys(tc).length > 0;
  }
</script>

<PageHead title={TITLE[groupId] ?? 'Rules'} icon={ICON[groupId] ?? 'file'} info={ABOUT[groupId]}>
  {#snippet actions()}
    <button type="button" class="btn ghost sm" onclick={() => (picking = true)} disabled={!items.length}>
      <Icon name="sparkle" size={13} /> Set up
    </button>
  {/snippet}
</PageHead>

<p class="muted small hub-lead">
  {groupId === 'commits'
    ? 'Each card is one commit setup. Open it to change details, or run Set up for a step-by-step pass.'
    : 'Each card is one pull-request setup. Open it to change details, or run Set up for a step-by-step pass.'}
</p>

<div class="rules-hub-grid">
  {#each items as tab (tab.id)}
    {@const enabled = config.tabs?.[tab.id]?.enabled !== false}
    <div class="rules-hub-wrap">
      <button type="button" class="rules-hub-card" class:dim={!enabled} onclick={() => onopen?.(tab.id)}>
        <span class="hub-icon"><Icon name={TAB_ICONS[tab.id] ?? 'file'} size={16} /></span>
        <span class="hub-body">
          <strong>{tab.label}</strong>
          <!-- cardSummary is the overview line — edit it above if the cards feel vague -->
          <span class="muted small">{cardSummary(tab)}</span>
          <span class="muted-2 small">{isCustomized(tab) ? 'Saved overrides' : 'Using defaults'}</span>
        </span>
        <span class="hub-side">
          <span class="pill {enabled ? 'ok' : 'idle'}">{enabled ? 'On' : 'Off'}</span>
          <span class="go"><Icon name="chevron-right" size={14} /></span>
        </span>
      </button>
      <button type="button" class="hub-setup btn ghost sm" onclick={() => (wizardTab = tab)}>
        Set up
      </button>
    </div>
  {/each}
</div>

{#if picking}
  <div class="pick-sheet sheet">
    <div class="sheet-head">
      <div class="sheet-title">Which setup?</div>
      <button type="button" class="icon-btn" aria-label="Close" onclick={() => (picking = false)}><Icon name="x" size={14} /></button>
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
  .hub-lead { margin: 0 0 10px; }
  .rules-hub-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 8px;
  }
  .rules-hub-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    height: 100%;
    min-height: 108px;
  }
  .rules-hub-card {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    min-height: 88px;
    flex: 1;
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
  .rules-hub-card.dim { opacity: 0.7; }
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
    gap: 2px;
    min-width: 0;
    flex: 1;
  }
  .hub-body strong {
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hub-side {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
    flex: none;
  }
  .hub-side .go { color: var(--muted-2); }
  .rules-hub-card:hover .go { color: var(--accent); }
  .hub-setup { align-self: flex-start; }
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
</style>
