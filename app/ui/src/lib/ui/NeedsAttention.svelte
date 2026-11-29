<script>
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import ActionButton from './ActionButton.svelte';
  import { attentionCount } from '../needsAttention.js';

  /**
   * Elevar-style Needs attention: only render when alerts have open items.
   * Rows expand for quick Fix / Apply / Connect, Open page, and View popup.
   */
  let {
    alerts = [],
    onnavigate,
    onfix,
    onapply,
    onconnect,
    onpopup,
    onrefresh,
    onfixall,
  } = $props();

  let openKey = $state(null);

  const visible = $derived((alerts ?? []).filter((a) => (a.items?.length || a.count || 0) > 0));
  const total = $derived(attentionCount(visible));

  $effect(() => {
    if (openKey && !visible.some((a) => a.key === openKey)) openKey = null;
  });

  $effect(() => {
    if (!openKey && visible.length === 1) openKey = visible[0].key;
  });

  function toggle(key) {
    openKey = openKey === key ? null : key;
  }

  function go(item) {
    if (!item?.href) return;
    onnavigate?.(item.href.section, item.href.opts ?? {});
  }

  async function runPrimary(item) {
    if (item.action === 'fix' && item.actionId) await onfix?.(item.actionId);
    else if (item.action === 'apply' && item.actionId) await onapply?.(item.actionId);
    else if (item.action === 'connect' && item.actionPath) await onconnect?.(item.actionPath);
    else go(item);
    await tick();
    onrefresh?.();
  }

  function primaryLabel(item) {
    if (item.action === 'fix') return 'Fix';
    if (item.action === 'apply') return 'Apply';
    if (item.action === 'connect') return 'Connect';
    return 'Open';
  }
</script>

{#if visible.length}
  <section class="needs-attn" data-testid="needs-attention" aria-label="Needs attention">
    <div class="needs-head">
      <Icon name="alert" size={14} />
      <span class="needs-title">Needs attention</span>
      <span class="needs-count">{total}</span>
      {#if onfixall}
        <ActionButton run={onfixall} label="Fix all" icon="wrench" size="sm" doneLabel="Queued" go={true} onresult={() => onrefresh?.()} />
      {/if}
    </div>
    <ul class="needs-list">
      {#each visible as a (a.key)}
        {@const open = openKey === a.key}
        <li class="needs-row" data-testid="needs-attention-{a.key}" data-severity={a.severity || 'warning'}>
          <div class="needs-rail {a.severity || 'warning'}">
            <button type="button" class="needs-label" onclick={() => toggle(a.key)}>
              {a.label}
            </button>
            <span class="needs-badge">{a.items?.length || a.count}</span>
            <button
              type="button"
              class="icon-btn sm needs-chevron"
              class:open
              aria-expanded={open}
              aria-label={open ? `Collapse ${a.label}` : `Expand ${a.label}`}
              data-testid="needs-attention-toggle-{a.key}"
              onclick={() => toggle(a.key)}
            >
              <Icon name={open ? 'chevron-up' : 'chevron'} size={14} />
            </button>
          </div>
          {#if open}
            <div class="needs-panel" data-testid="needs-attention-panel-{a.key}">
              {#if !(a.items?.length)}
                <p class="muted small">No open items.</p>
              {:else}
                <ul class="needs-items">
                  {#each a.items as item (item.id)}
                    <li class="needs-item" data-testid="needs-attention-item-{item.id}">
                      <div class="needs-item-text">
                        <strong>{item.title}</strong>
                        {#if item.why}<span class="muted small">{item.why}</span>{/if}
                      </div>
                      <div class="needs-item-actions">
                        <ActionButton
                          run={() => runPrimary(item)}
                          label={primaryLabel(item)}
                          size="sm"
                          doneLabel="Ok"
                          go={item.action === 'connect' || item.action === 'apply'}
                        />
                        {#if item.href}
                          <button type="button" class="btn ghost sm" onclick={() => go(item)}>
                            {item.href.opts?.tab === 'work' ? 'Work' : 'Open'}
                            <span class="go"><Icon name="chevron-right" size={12} /></span>
                          </button>
                        {/if}
                        {#if item.popup}
                          <button
                            type="button"
                            class="btn ghost sm"
                            onclick={() => onpopup?.(item)}
                            title="View details"
                          >
                            View
                          </button>
                        {/if}
                      </div>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}

<style>
  .needs-attn {
    margin: 0 0 10px;
    padding: 10px 12px;
    border-radius: var(--radius);
    border: 1px solid var(--line-strong);
    background: var(--panel);
  }
  .needs-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;
    color: var(--warn);
    font-size: 11px;
    font-weight: 650;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .needs-title { color: var(--muted); }
  .needs-count {
    margin-left: auto;
    font-variant-numeric: tabular-nums;
    font-size: 10.5px;
    font-weight: 650;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--warn-soft);
    color: var(--warn);
  }
  .needs-head :global(.action) {
    text-transform: none;
    letter-spacing: 0;
  }
  .needs-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .needs-rail {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 2px 0 8px;
    border-left: 3px solid var(--warn);
  }
  .needs-rail.critical { border-left-color: var(--bad); }
  .needs-rail.info { border-left-color: var(--accent); }
  .needs-label {
    flex: 1;
    min-width: 0;
    border: 0;
    background: none;
    padding: 0;
    text-align: left;
    font: inherit;
    font-weight: 600;
    font-size: 12.5px;
    color: var(--fg);
    cursor: pointer;
  }
  .needs-label:hover { text-decoration: underline; }
  .needs-badge {
    flex: none;
    font-size: 10.5px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    padding: 1px 6px;
    border-radius: 6px;
    background: var(--warn-soft);
    color: var(--warn);
  }
  .needs-rail.critical .needs-badge { background: var(--bad-soft); color: var(--bad); }
  .needs-chevron { color: var(--muted); }
  .needs-chevron.open { color: var(--accent); }
  .needs-panel {
    margin: 0 0 4px 4px;
    padding: 4px 0 4px 10px;
    border-left: 1px solid var(--line-soft);
  }
  .needs-items { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .needs-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--panel-2);
    border: 1px solid var(--line-soft);
  }
  .needs-item-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 140px;
  }
  .needs-item-text strong {
    font-size: 12.5px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .needs-item-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    flex: none;
  }
  @media (max-width: 520px) {
    .needs-item { flex-direction: column; align-items: stretch; }
    .needs-item-actions { width: 100%; }
    .needs-item-actions :global(.action),
    .needs-item-actions > .btn {
      flex: 1 1 auto;
    }
    .needs-item-actions :global(.btn) { width: 100%; }
  }
</style>
