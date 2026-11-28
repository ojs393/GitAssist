<script>
  import { layoutTopology, layoutRepoTopology } from './layout.js';
  import { assignRepoHub } from './assignRepoHub.js';
  import EdgePausePopup from './EdgePausePopup.svelte';
  import Icon from '../ui/Icon.svelte';
  import RepoAvatar from '../ui/RepoAvatar.svelte';

  /**
   * mode 'destinations': destinations[] → flat graph (RepoDetail)
   * mode 'repos': repos[] → This machine → Public/Private → repos (Overview)
   */
  let {
    mode = 'destinations',
    destinations = [],
    repos = [],
    localLabel = 'This machine',
    onlocalclick,
    onnodeclick,
    onhubclick,
    onedgepause,
  } = $props();

  let root = $state(null);
  let width = $state(0);
  let height = $state(0);
  /** @type {{ id: string, x: number, y: number } | null} */
  let popup = $state(null);
  /** @type {HTMLElement | SVGElement | null} */
  let popupReturnFocus = null;

  const layout = $derived(
    mode === 'repos'
      ? layoutRepoTopology({ width, height, repos, hubFor: assignRepoHub })
      : layoutTopology({ width, height, destinations }),
  );
  const popupDest = $derived(
    popup ? destinations.find((d) => d.id === popup.id) : null,
  );

  function closePopup() {
    popup = null;
    const el = popupReturnFocus;
    popupReturnFocus = null;
    queueMicrotask(() => {
      try {
        el?.focus?.({ preventScroll: true });
      } catch {
        // Element may have been removed on resize/reflow.
      }
    });
  }

  function clamp(n, lo, hi) {
    if (lo > hi) return (lo + hi) / 2;
    return Math.min(Math.max(n, lo), hi);
  }

  function visibilityIcon(visibility) {
    if (visibility === 'private') return 'lock';
    if (visibility === 'public') return 'eye';
    return '';
  }

  function syncText(node) {
    const parts = [];
    if (node.ahead) parts.push(`+${node.ahead}`);
    if (node.behind) parts.push(`−${node.behind}`);
    return parts.join(' ');
  }

  function syncTitle(node) {
    const parts = [];
    if (node.ahead) parts.push(`${node.ahead} ahead`);
    if (node.behind) parts.push(`${node.behind} behind`);
    return parts.join(', ');
  }

  function nodeName(node) {
    const bits = [node.label || (node.kind === 'hub' ? 'Hub' : 'Destination')];
    if (node.visibility === 'private') bits.push('private');
    else if (node.visibility === 'public') bits.push('public');
    if (node.paused) bits.push('paused');
    const sync = syncTitle(node);
    if (sync) bits.push(sync);
    return bits.join(', ');
  }

  function iconSize(r) {
    // Match the old bordered diameter (face was 2r).
    return Math.round(r * 2);
  }

  function labelStyle(node) {
    const max = Math.max(18, Number(node?.labelMax) || Math.round((node?.r || 20) * 2.4));
    const r = Number(node?.r) || 20;
    const font = r < 16 ? 8 : r < 20 ? 9 : r < 26 ? 10 : 11;
    const line = font + 2;
    const padX = r < 18 ? 2 : 4;
    return `max-width:${max}px;font-size:${font}px;line-height:${line}px;padding:1px ${padX}px`;
  }

  function badgeSize(r) {
    return r < 18 ? 12 : 16;
  }

  function badgeIcon(r) {
    return r < 18 ? 8 : 10;
  }

  function openEdge(edge, node, event) {
    if (!edge.interactive || !root) return;
    const rect = root.getBoundingClientRect();
    const pointer = event && (event.clientX || event.clientY);
    const rawX = pointer ? event.clientX - rect.left : (layout.local.x + (node?.x ?? layout.local.x)) / 2;
    const rawY = pointer ? event.clientY - rect.top : (layout.local.y + (node?.y ?? layout.local.y)) / 2;
    const half = Math.min(150, rect.width / 2);
    const from = event?.currentTarget;
    popupReturnFocus = from && typeof from.focus === 'function' ? from : null;
    popup = {
      id: edge.id,
      x: clamp(rawX, half, rect.width - half),
      y: clamp(rawY, 12, Math.max(12, rect.height - 96)),
    };
  }

  function onEdgeKey(event, edge, node) {
    if (!edge.interactive) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openEdge(edge, node, event);
  }

  function confirmPause() {
    if (!popup) return;
    const id = popup.id;
    onedgepause?.(id);
    closePopup();
  }

  function edgeNode(edge) {
    if (edge.kind === 'dest' || edge.kind === 'repo') {
      return layout.nodes.find((n) => n.id === edge.id) ?? null;
    }
    return layout.hubs.find((h) => edge.id.endsWith(h.id)) ?? null;
  }

  $effect(() => {
    const el = root;
    if (!el) return;
    let prevW = 0;
    let prevH = 0;
    const apply = (w, h) => {
      const nextW = Math.round(w);
      const nextH = Math.round(h);
      if (nextW === prevW && nextH === prevH) return;
      const resized = prevW !== 0 && (Math.abs(nextW - prevW) > 1 || Math.abs(nextH - prevH) > 1);
      prevW = nextW;
      prevH = nextH;
      width = nextW;
      height = nextH;
      if (resized) closePopup();
    };
    apply(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) apply(rect.width, rect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  });

  $effect(() => {
    if (popup && !destinations.some((d) => d.id === popup.id)) closePopup();
  });
</script>

<div class="topology" class:repos={mode === 'repos'} bind:this={root} role="group" aria-label="Destinations">
  {#if width > 0 && height > 0}
    <button
      type="button"
      class="topo-node local"
      style="left: {layout.local.x}px; top: {layout.local.y}px;"
      aria-label={localLabel}
      onclick={() => onlocalclick?.()}
    >
      <span class="topo-rise">
        <span class="topo-node-face" style="width: {layout.local.r * 2}px; height: {layout.local.r * 2}px">
          <Icon name="layout" size={iconSize(layout.local.r)} stroke={1.5} />
        </span>
        <span class="topo-label below" title={localLabel} style={labelStyle({ r: layout.local.r, labelMax: Math.min(140, Math.round(width * 0.35)) })}>{localLabel}</span>
      </span>
    </button>

    {#each layout.hubs as hub, i (hub.id)}
      {@const vis = visibilityIcon(hub.visibility)}
      <button
        type="button"
        class="topo-node hub"
        class:public={hub.visibility === 'public'}
        class:private={hub.visibility === 'private'}
        class:compact={hub.r < 20}
        style="left: {hub.x}px; top: {hub.y}px; --i: {i}"
        aria-label={hub.label}
        title={hub.label}
        onclick={() => onhubclick?.(hub.visibility)}
      >
        <span class="topo-rise">
          <span class="topo-node-face" style="width: {hub.r * 2}px; height: {hub.r * 2}px">
            <Icon name={vis || 'folder'} size={iconSize(hub.r)} stroke={1.5} />
          </span>
          <span class="topo-label below" title={hub.label} style={labelStyle(hub)}>{hub.label}</span>
        </span>
      </button>
    {/each}

    {#each layout.nodes as node, i (node.id)}
      {@const vis = visibilityIcon(node.visibility)}
      {@const sync = syncText(node)}
      {@const isRepo = node.kind === 'repo'}
      <button
        type="button"
        class="topo-node dest"
        class:repo={isRepo}
        class:paused={node.paused}
        class:compact={node.r < 20}
        style="left: {node.x}px; top: {node.y}px; --i: {i}"
        aria-label={nodeName(node)}
        title={node.label}
        onclick={() => onnodeclick?.(node.id, node)}
      >
        <span class="topo-rise">
          <span class="topo-node-face" style="width: {node.r * 2}px; height: {node.r * 2}px">
            {#if isRepo}
              <span class="topo-avatar">
                <RepoAvatar
                  login={node.avatarLogin || ''}
                  owner={node.owner || 'unknown'}
                  src={node.appIcon || ''}
                  round={true}
                  size={iconSize(node.r)}
                />
              </span>
            {:else}
              <Icon name="folder" size={iconSize(node.r)} stroke={1.5} />
            {/if}
            {#if node.paused}
              <span class="topo-badge pause" title="Paused" style="width:{badgeSize(node.r)}px;height:{badgeSize(node.r)}px">
                <Icon name="pause" size={badgeIcon(node.r)} stroke={2.2} />
              </span>
            {/if}
            {#if vis && !isRepo}
              <span class="topo-badge vis" title={node.visibility === 'private' ? 'Private' : 'Public'} style="width:{badgeSize(node.r)}px;height:{badgeSize(node.r)}px">
                <Icon name={vis} size={badgeIcon(node.r)} stroke={2} />
              </span>
            {/if}
          </span>
          {#if sync}<span class="topo-sync" title={syncTitle(node)}>{sync}</span>{/if}
          <span class="topo-label below" title={node.label} style={labelStyle(node)}>{node.label}</span>
        </span>
      </button>
    {/each}

    <svg class="topology-svg" width={width} height={height} viewBox="0 0 {width} {height}">
      {#each layout.edges as edge, i (edge.id)}
        {@const node = edgeNode(edge)}
        <g
          class="topo-edge"
          class:flow={!edge.paused}
          class:dashed={edge.paused}
          class:hot={popup?.id === edge.id}
          class:passive={!edge.interactive}
          style="--i: {edge.i ?? i}"
        >
          <path class="topo-edge-line" pathLength="1" d={edge.d} />
          {#if !edge.paused}
            <path class="topo-edge-flow" pathLength="1" d={edge.d} />
          {/if}
          {#if edge.interactive}
            <path
              class="topo-edge-hit"
              d={edge.d}
              role="button"
              tabindex="0"
              aria-label="{node?.label ?? 'Destination'}: {edge.paused ? 'Resume commits to this repo' : 'Pause commits to this repo'}"
              aria-expanded={popup?.id === edge.id}
              onclick={(e) => openEdge(edge, node, e)}
              onkeydown={(e) => onEdgeKey(e, edge, node)}
            >
              <title>{edge.paused ? 'Resume commits to this repo' : 'Pause commits to this repo'}</title>
            </path>
          {/if}
        </g>
      {/each}
    </svg>
  {/if}

  <EdgePausePopup
    open={!!popup && !!popupDest}
    x={popup?.x ?? 0}
    y={popup?.y ?? 0}
    paused={!!popupDest?.paused}
    label={popupDest?.label ?? ''}
    onconfirm={confirmPause}
    onclose={closePopup}
  />
</div>
