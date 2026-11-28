const MIN_GAP = 88;
const NODE_R = 28;
const LOCAL_R = 36;
/** Room under the local glyph for the "This machine" label (gap + line). */
export const LOCAL_LABEL_H = 22;
const DEFAULT_TOP_Y = 96;
const DEFAULT_ROW_PITCH = 88;
const MIN_ROW_PITCH = 48;
/** Dest/repo names sit under the glyph; edges stop at the label bottom. */
const ROW_CLEARANCE = NODE_R + LOCAL_LABEL_H + 16;
const MIN_TOP_Y = NODE_R + 8;

/** Flat destinations above local (RepoDetail / legacy Overview). */
export function layoutTopology({ width, height, destinations }) {
  const maxPerRow = Math.max(1, Math.floor((width - 80) / MIN_GAP));
  const n = destinations.length;
  const rowCount = Math.max(1, Math.ceil((n || 1) / maxPerRow));
  const maxLocalY = height - LOCAL_R - LOCAL_LABEL_H - 4;

  let localY = Math.min(height - LOCAL_R - LOCAL_LABEL_H - 8, maxLocalY);
  const lastCenterMaxFor = (ly) => ly - LOCAL_R - ROW_CLEARANCE;

  while (lastCenterMaxFor(localY) < MIN_TOP_Y && localY < maxLocalY) {
    localY = Math.min(maxLocalY, localY + 8);
  }

  let lastCenterMax = lastCenterMaxFor(localY);
  let topY = DEFAULT_TOP_Y;
  let rowPitch = DEFAULT_ROW_PITCH;

  if (n === 0) {
    // Local alone.
  } else if (rowCount === 1) {
    topY = Math.min(DEFAULT_TOP_Y, Math.max(MIN_TOP_Y, lastCenterMax));
  } else {
    const naturalLast = DEFAULT_TOP_Y + (rowCount - 1) * DEFAULT_ROW_PITCH;
    if (naturalLast <= lastCenterMax) {
      topY = DEFAULT_TOP_Y;
      rowPitch = DEFAULT_ROW_PITCH;
    } else {
      const topAtMinPitch = lastCenterMax - (rowCount - 1) * MIN_ROW_PITCH;
      if (topAtMinPitch >= DEFAULT_TOP_Y) {
        topY = DEFAULT_TOP_Y;
        rowPitch = (lastCenterMax - topY) / (rowCount - 1);
      } else if (topAtMinPitch >= MIN_TOP_Y) {
        topY = topAtMinPitch;
        rowPitch = MIN_ROW_PITCH;
      } else {
        topY = MIN_TOP_Y;
        if (lastCenterMax - topY < 0 && localY < maxLocalY) {
          localY = Math.min(maxLocalY, MIN_TOP_Y + LOCAL_R + ROW_CLEARANCE);
          lastCenterMax = lastCenterMaxFor(localY);
        }
        rowPitch = Math.max(0, (lastCenterMaxFor(localY) - topY) / (rowCount - 1));
      }
    }
  }

  const local = { x: width / 2, y: localY, r: LOCAL_R };
  const nodes = [];
  const edges = [];
  destinations.forEach((d, i) => {
    const row = Math.floor(i / maxPerRow);
    const idx = i % maxPerRow;
    const count = Math.min(maxPerRow, destinations.length - row * maxPerRow);
    const rowWidth = (count - 1) * MIN_GAP;
    const startX = width / 2 - rowWidth / 2;
    const x = startX + idx * MIN_GAP;
    const y = topY + row * rowPitch;
    nodes.push({ ...d, x, y, r: NODE_R, kind: 'dest' });
    // Stop at the bottom of the name under the icon — never through the text.
    const labelBottom = y + NODE_R + LOCAL_LABEL_H;
    edges.push({
      id: d.id,
      kind: 'dest',
      paused: !!d.paused,
      interactive: true,
      d: curve(local.x, local.y - LOCAL_R, x, labelBottom),
    });
  });
  return { local, hubs: [], nodes, edges };
}

const BASE_REPO_R = 30;
const BASE_HUB_R = 30;
/** Space reserved under hub icon for the Public/Private label. */
export const HUB_LABEL_H = 22;
const MIN_REPO_GAP = 88;
const MIN_REPO_ROW_PITCH = 100;
const HUB_ABOVE_LOCAL = 48;
/** Reference height the radii were tuned for; shorter canvases scale down. */
const LAYOUT_REF_H = 520;

export function hubForVisibility(visibility) {
  if (visibility === 'public') return 'public';
  return 'private';
}

/** Three-tier: repos → Public/Private hubs → This machine. */
export function layoutRepoTopology({ width, height, repos, hubFor = hubForVisibility }) {
  const publicRepos = [];
  const privateRepos = [];
  for (const r of repos ?? []) {
    if (hubFor(r.visibility) === 'public') publicRepos.push(r);
    else privateRepos.push(r);
  }

  const scale = Math.max(0.72, Math.min(1, (height || LAYOUT_REF_H) / LAYOUT_REF_H));
  const REPO_R = Math.round(BASE_REPO_R * scale);
  const HUB_R = Math.round(BASE_HUB_R * scale);
  const localR = Math.round(LOCAL_R * scale);
  const localLabelH = Math.round(LOCAL_LABEL_H * Math.max(0.9, scale));
  const hubLabelH = Math.round(HUB_LABEL_H * Math.max(0.85, scale));
  const hubAbove = Math.round(HUB_ABOVE_LOCAL * scale);
  const minGap = Math.max(64, Math.round(MIN_REPO_GAP * scale));
  const minPitch = Math.max(72, Math.round(MIN_REPO_ROW_PITCH * scale));

  const edgePad = Math.max(14, Math.min(22, width * 0.018));
  // Keep glyph + "This machine" label inside the frame.
  const maxLocalY = height - localR - localLabelH - 6;
  let localY = Math.min(maxLocalY, Math.max(localR + hubLabelH + 40, maxLocalY));
  const local = { x: width / 2, y: localY, r: localR };

  // Hubs close above This machine; leave room for labels under the icons.
  const hubY = Math.max(
    HUB_R + hubLabelH + 28,
    Math.min(localY - localR - HUB_R - hubAbove - hubLabelH, localY - localR - HUB_R - hubLabelH - 16),
  );
  const mid = width / 2;
  const leftShare = publicRepos.length + privateRepos.length === 0
    ? 0.5
    : Math.max(0.28, Math.min(0.72, publicRepos.length / Math.max(1, publicRepos.length + privateRepos.length)));
  // Hub centers sit in the middle of each column band.
  const leftBand = { x0: edgePad, x1: mid - 10 };
  const rightBand = { x0: mid + 10, x1: width - edgePad };
  const leftX = (leftBand.x0 + leftBand.x1) / 2;
  const rightX = (rightBand.x0 + rightBand.x1) / 2;
  void leftShare;

  const hubs = [
    {
      id: 'hub-public',
      kind: 'hub',
      visibility: 'public',
      label: 'Public',
      x: leftX,
      y: hubY,
      r: HUB_R,
      labelH: hubLabelH,
    },
    {
      id: 'hub-private',
      kind: 'hub',
      visibility: 'private',
      label: 'Private',
      x: rightX,
      y: hubY,
      r: HUB_R,
      labelH: hubLabelH,
    },
  ];

  const hubByVis = { public: hubs[0], private: hubs[1] };
  const repoLabelH = localLabelH;
  // Repos sit above hubs; leave room for the name under each repo before the hub glyph.
  const maxRepoBottom = hubY - HUB_R - REPO_R - repoLabelH - Math.round(18 * scale);

  function placeColumn(list, band) {
    const nodes = [];
    if (!list.length) return nodes;
    const inner = Math.max(80, band.x1 - band.x0);
    const maxPerRow = Math.max(1, Math.floor(inner / minGap));
    const rowCount = Math.ceil(list.length / maxPerRow);
    const topMin = REPO_R + 10;
    let pitch = minPitch;
    let topY = topMin;
    if (rowCount > 1) {
      const natural = topMin + (rowCount - 1) * minPitch;
      if (natural <= maxRepoBottom) {
        pitch = (maxRepoBottom - topMin) / (rowCount - 1);
        topY = topMin;
      } else {
        pitch = Math.max(Math.round(64 * scale), (maxRepoBottom - topMin) / (rowCount - 1));
        topY = Math.max(topMin, maxRepoBottom - (rowCount - 1) * pitch);
      }
    } else {
      topY = Math.max(topMin, Math.min(maxRepoBottom, topMin + (maxRepoBottom - topMin) * 0.28));
    }

    list.forEach((repo, i) => {
      const row = Math.floor(i / maxPerRow);
      const idx = i % maxPerRow;
      const count = Math.min(maxPerRow, list.length - row * maxPerRow);
      // Spread across the full band — no big empty side gutters.
      const gap = count > 1 ? (inner - REPO_R * 2) / (count - 1) : 0;
      const startX = band.x0 + REPO_R;
      const x = count === 1 ? (band.x0 + band.x1) / 2 : startX + idx * gap;
      const y = topY + row * pitch;
      nodes.push({ ...repo, x, y, r: REPO_R, kind: 'repo' });
    });
    return nodes;
  }

  const nodes = [
    ...placeColumn(publicRepos, leftBand).map((n) => ({ ...n, hubId: 'hub-public' })),
    ...placeColumn(privateRepos, rightBand).map((n) => ({ ...n, hubId: 'hub-private' })),
  ];

  const edges = [];
  for (const hub of hubs) {
    // From This machine up: stop at the bottom of "Public"/"Private", not through the words.
    const hubLabelBottom = hub.y + hub.r + hub.labelH;
    edges.push({
      id: `local-${hub.id}`,
      kind: 'hub',
      paused: false,
      interactive: false,
      d: curve(local.x, local.y - localR, hub.x, hubLabelBottom),
    });
  }
  nodes.forEach((node, i) => {
    const hub =
      hubByVis[node.visibility === 'public' ? 'public' : 'private'] ??
      hubs.find((h) => h.id === node.hubId);
    if (!hub) return;
    // From hub up: stop at the bottom of the repo name under the icon.
    const repoLabelBottom = node.y + node.r + repoLabelH;
    edges.push({
      id: node.id,
      kind: 'repo',
      paused: !!node.paused,
      interactive: false,
      d: curve(hub.x, hub.y - hub.r, node.x, repoLabelBottom),
      i,
    });
  });

  return { local, hubs, nodes, edges };
}

function curve(x1, y1, x2, y2) {
  const mid = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`;
}
