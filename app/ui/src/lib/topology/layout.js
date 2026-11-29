const BASE_NODE_R = 28;
const BASE_LOCAL_R = 36;
/** Room under the local glyph for the "This machine" label (gap + line). */
export const LOCAL_LABEL_H = 22;
const DEFAULT_TOP_Y = 96;
const DEFAULT_ROW_PITCH = 88;
const MIN_ROW_PITCH = 48;
const FRAME_TOP = 12;
const FRAME_SIDE = 8;
const LAYOUT_REF_W = 900;
const LAYOUT_REF_H = 520;

/** Shrink icons/gaps for short *or* narrow canvases (phone / split window).
 * Cap below 1 so fullscreen never grows avatars into labels. */
export function layoutScale(width, height) {
  const hScale = (height || LAYOUT_REF_H) / LAYOUT_REF_H;
  const wScale = (width || LAYOUT_REF_W) / LAYOUT_REF_W;
  // Soft ceiling: tall/wide windows stay readable instead of ballooning icons.
  const raw = Math.min(hScale, wScale);
  return Math.max(0.4, Math.min(0.92, raw));
}

/** Label half-width that stays inside a column band (never crosses mid). */
function labelMaxInBand(x, band, centerGap, hardCap) {
  const pad = 4;
  const roomLeft = Math.max(0, x - band.x0 - pad);
  const roomRight = Math.max(0, band.x1 - x - pad);
  const byBand = Math.floor(Math.min(roomLeft, roomRight) * 2);
  const byGap = centerGap > 0 ? Math.floor(centerGap - 8) : hardCap;
  return Math.max(24, Math.min(hardCap, byBand || hardCap, byGap || hardCap));
}

/** Flat destinations above local (RepoDetail / legacy Overview). */
export function layoutTopology({ width, height, destinations }) {
  const scale = layoutScale(width, height);
  const NODE_R = Math.max(14, Math.round(BASE_NODE_R * scale));
  const LOCAL_R = Math.max(18, Math.round(BASE_LOCAL_R * scale));
  const labelH = Math.max(14, Math.round(LOCAL_LABEL_H * Math.max(0.75, scale)));
  const minGap = Math.max(48, Math.round(88 * scale));
  const defaultPitch = Math.max(Math.max(NODE_R * 2 + labelH + 8, 56), Math.round(DEFAULT_ROW_PITCH * scale));
  const minPitch = Math.max(NODE_R * 2 + labelH + 4, Math.round(MIN_ROW_PITCH * scale));
  const rowClearance = NODE_R + labelH + Math.round(16 * scale);
  const topFloor = Math.max(FRAME_TOP + NODE_R + Math.round(18 * scale), FRAME_TOP + NODE_R);
  const maxPerRow = Math.max(1, Math.floor((width - Math.round(48 * scale)) / minGap));
  const n = destinations.length;
  const rowCount = Math.max(1, Math.ceil((n || 1) / maxPerRow));
  const maxLocalY = height - LOCAL_R - labelH - 8;

  let localY = Math.min(height - LOCAL_R - labelH - 8, maxLocalY);
  const lastCenterMaxFor = (ly) => ly - LOCAL_R - rowClearance;

  while (lastCenterMaxFor(localY) < topFloor && localY < maxLocalY) {
    localY = Math.min(maxLocalY, localY + 8);
  }

  let lastCenterMax = lastCenterMaxFor(localY);
  let topY = Math.max(Math.round(DEFAULT_TOP_Y * scale), topFloor);
  let rowPitch = defaultPitch;

  if (n === 0) {
    // Local alone.
  } else if (rowCount === 1) {
    topY = Math.min(topY, Math.max(topFloor, lastCenterMax));
  } else {
    const naturalLast = topY + (rowCount - 1) * defaultPitch;
    if (naturalLast <= lastCenterMax) {
      rowPitch = defaultPitch;
    } else {
      const topAtMinPitch = lastCenterMax - (rowCount - 1) * minPitch;
      if (topAtMinPitch >= topY) {
        rowPitch = (lastCenterMax - topY) / (rowCount - 1);
      } else if (topAtMinPitch >= topFloor) {
        topY = topAtMinPitch;
        rowPitch = minPitch;
      } else {
        topY = topFloor;
        if (lastCenterMax - topY < 0 && localY < maxLocalY) {
          localY = Math.min(maxLocalY, topFloor + LOCAL_R + rowClearance);
          lastCenterMax = lastCenterMaxFor(localY);
        }
        rowPitch = Math.max(minPitch * 0.85, (lastCenterMaxFor(localY) - topY) / Math.max(1, rowCount - 1));
      }
    }
  }

  const local = { x: width / 2, y: localY, r: LOCAL_R, labelH };
  const nodes = [];
  const edges = [];
  const band = { x0: FRAME_SIDE + 4, x1: width - FRAME_SIDE - 4 };
  destinations.forEach((d, i) => {
    const row = Math.floor(i / maxPerRow);
    const idx = i % maxPerRow;
    const count = Math.min(maxPerRow, destinations.length - row * maxPerRow);
    const step =
      count > 1
        ? Math.max(minGap, Math.min(minGap * 1.35, (width - NODE_R * 2 - 32) / (count - 1)))
        : 0;
    const rowWidth = (count - 1) * step;
    const startX = width / 2 - rowWidth / 2;
    const x = count === 1 ? width / 2 : startX + idx * step;
    const y = topY + row * rowPitch;
    const labelMax = labelMaxInBand(x, band, count > 1 ? step : Math.min(160, width * 0.4), 110);
    nodes.push({ ...d, x, y, r: NODE_R, kind: 'dest', labelH, labelMax });
    const labelBottom = y + NODE_R + labelH;
    edges.push({
      id: d.id,
      kind: 'dest',
      paused: !!d.paused,
      interactive: true,
      d: curve(local.x, local.y - LOCAL_R, x, labelBottom),
    });
  });
  return { local, hubs: [], nodes, edges, scale };
}

const BASE_REPO_R = 26;
const BASE_HUB_R = 26;
/** Space reserved under hub icon for the Public/Private label. */
export const HUB_LABEL_H = 22;
const MIN_REPO_GAP = 88;
const MIN_REPO_ROW_PITCH = 100;
const HUB_ABOVE_LOCAL = 48;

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

  const narrow = width < 560;
  const phone = width < 440;
  const scale = Math.max(0.34, layoutScale(width, height) * (phone ? 0.86 : narrow ? 0.92 : 1));

  let REPO_R = Math.max(10, Math.round(BASE_REPO_R * scale));
  let HUB_R = Math.max(10, Math.round(BASE_HUB_R * scale));
  const localR = Math.max(13, Math.round(BASE_LOCAL_R * scale));
  let localLabelH = Math.max(11, Math.round(LOCAL_LABEL_H * Math.max(0.62, scale)));
  let hubLabelH = Math.max(11, Math.round(HUB_LABEL_H * Math.max(0.62, scale)));
  const hubAbove = Math.round(HUB_ABOVE_LOCAL * scale);

  // Mid gutter keeps Public/Private labels and edge repo names from colliding.
  const midGap = Math.max(phone ? 16 : 12, Math.round((phone ? 18 : 14) * scale));
  const edgePad = Math.max(FRAME_SIDE + 4, Math.min(14, width * 0.02));
  const mid = width / 2;
  const leftBand = { x0: edgePad, x1: mid - midGap / 2 };
  const rightBand = { x0: mid + midGap / 2, x1: width - edgePad };
  const halfBand = Math.max(48, leftBand.x1 - leftBand.x0);

  // At most 2 icons/column on narrow; otherwise fit by pitch.
  // Cap columns so fullscreen never packs six fat avatars over their names.
  const perRowCap = phone ? 2 : narrow ? 2 : width < 780 ? 3 : width < 1000 ? 4 : 5;
  const hardLabelCap = phone ? 56 : narrow ? 72 : 88;

  // Center spacing must clear icons + a comfortable label slice.
  let minGap = Math.max(
    REPO_R * 2 + (phone ? 16 : 12),
    Math.min(Math.round(MIN_REPO_GAP * scale), Math.floor(halfBand / Math.max(1.05, perRowCap - 0.15))),
  );

  // Shrink radii until capped icons fit the column with label room.
  for (let guard = 0; guard < 8; guard++) {
    const need = perRowCap * (REPO_R * 2 + 10) + 8;
    if (halfBand >= need) break;
    REPO_R = Math.max(10, REPO_R - 1);
    HUB_R = Math.max(10, Math.min(HUB_R, REPO_R));
    minGap = Math.max(REPO_R * 2 + 10, Math.floor(halfBand / Math.max(1, perRowCap)));
  }

  const repoLabelH = localLabelH;
  // Row pitch must clear icon + name of the row above.
  let minPitch = Math.max(
    REPO_R * 2 + repoLabelH + (phone ? 10 : 8),
    Math.round(MIN_REPO_ROW_PITCH * scale * (phone ? 0.7 : narrow ? 0.8 : 1)),
  );

  const maxLocalY = height - localR - localLabelH - 10;
  let localY = Math.min(maxLocalY, Math.max(localR + hubLabelH + 36, maxLocalY));
  const local = { x: width / 2, y: localY, r: localR, labelH: localLabelH };

  const syncAbove = Math.round(12 * scale);
  const topMin = FRAME_TOP + REPO_R + syncAbove;
  const gapRepoToHub = Math.max(8, Math.round(14 * scale));

  let hubY = Math.min(
    localY - localR - HUB_R - hubAbove - hubLabelH,
    localY - localR - HUB_R - hubLabelH - 14,
  );
  hubY = Math.max(HUB_R + hubLabelH + topMin + REPO_R + repoLabelH + gapRepoToHub, hubY);

  const minHubForRepos = topMin + REPO_R + repoLabelH + gapRepoToHub + HUB_R;
  if (hubY < minHubForRepos) {
    hubY = Math.min(localY - localR - HUB_R - hubLabelH - 6, Math.max(hubY, minHubForRepos));
  }
  // Never let hub labels sit on This machine.
  const hubLabelBottomMax = localY - localR - 6;
  if (hubY + HUB_R + hubLabelH > hubLabelBottomMax) {
    hubY = Math.max(HUB_R + 8, hubLabelBottomMax - HUB_R - hubLabelH);
  }

  const leftX = (leftBand.x0 + leftBand.x1) / 2;
  const rightX = (rightBand.x0 + rightBand.x1) / 2;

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
      labelMax: labelMaxInBand(leftX, leftBand, halfBand, 90),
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
      labelMax: labelMaxInBand(rightX, rightBand, halfBand, 90),
    },
  ];

  const hubByVis = { public: hubs[0], private: hubs[1] };

  // Repos sit above hubs; name under icon must clear hub glyph.
  let maxRepoBottom = hubY - HUB_R - gapRepoToHub - repoLabelH;
  // maxRepoBottom is the lowest allowed repo *center* such that name clears hub.
  // nameBottom = y + REPO_R + repoLabelH <= hubY - HUB_R - gapRepoToHub
  // => y <= hubY - HUB_R - gapRepoToHub - REPO_R - repoLabelH
  maxRepoBottom = hubY - HUB_R - gapRepoToHub - REPO_R - repoLabelH;
  if (maxRepoBottom < topMin) {
    // Short canvas: pull local/hubs down as far as possible, then accept topMin.
    const lift = topMin - maxRepoBottom;
    localY = Math.min(maxLocalY, localY + lift);
    local.y = localY;
    hubY = Math.min(hubY + lift, localY - localR - HUB_R - hubLabelH - 6);
    hubs[0].y = hubY;
    hubs[1].y = hubY;
    maxRepoBottom = Math.max(topMin, hubY - HUB_R - gapRepoToHub - REPO_R - repoLabelH);
  }

  function placeColumn(list, band) {
    const nodes = [];
    if (!list.length) return nodes;
    const bandW = Math.max(40, band.x1 - band.x0);
    // Keep icons inset so edge labels stay readable (not "a...") and never cross mid.
    const wantLabel = Math.min(hardLabelCap, phone ? 52 : narrow ? 64 : 80);
    const inset = Math.max(REPO_R + 2, Math.ceil(wantLabel / 2) + 2);
    let innerLeft = band.x0 + inset;
    let innerRight = band.x1 - inset;
    if (innerRight - innerLeft < REPO_R * 2 + 8) {
      // Band too tight for full label inset — fall back to icon-only inset.
      innerLeft = band.x0 + REPO_R + 2;
      innerRight = band.x1 - REPO_R - 2;
    }
    const inner = Math.max(REPO_R * 2, innerRight - innerLeft);
    const pitchX = Math.max(minGap, REPO_R * 2 + wantLabel * 0.55 + 8);
    let maxPerRow = Math.max(1, Math.min(perRowCap, Math.floor(inner / pitchX) + 1));
    while (maxPerRow > 1 && inner / Math.max(1, maxPerRow - 1) < pitchX) maxPerRow -= 1;

    const rowCount = Math.ceil(list.length / maxPerRow);
    let pitch = minPitch;
    let topY = topMin;

    if (rowCount > 1) {
      const span = maxRepoBottom - topMin;
      if (span >= (rowCount - 1) * minPitch) {
        pitch = Math.min(minPitch * 1.15, span / (rowCount - 1));
        topY = topMin;
      } else if (span > 0) {
        pitch = Math.max(REPO_R * 2 + repoLabelH + 4, span / (rowCount - 1));
        topY = topMin;
        if (topY + (rowCount - 1) * pitch > maxRepoBottom) {
          pitch = Math.max(REPO_R * 2 + 8, span / Math.max(1, rowCount - 1));
        }
      }
    } else {
      const room = Math.max(0, maxRepoBottom - topMin);
      topY = topMin + Math.min(room * 0.1, Math.round(16 * scale));
      if (topY > maxRepoBottom) topY = maxRepoBottom;
    }

    list.forEach((repo, i) => {
      const row = Math.floor(i / maxPerRow);
      const idx = i % maxPerRow;
      const count = Math.min(maxPerRow, list.length - row * maxPerRow);
      const gap = count > 1 ? inner / (count - 1) : 0;
      const x = count === 1 ? (band.x0 + band.x1) / 2 : innerLeft + idx * gap;
      let y = topY + row * pitch;
      if (y > maxRepoBottom) y = maxRepoBottom;
      const centerGap = count > 1 ? gap : Math.min(bandW * 0.9, wantLabel * 1.5);
      const labelMax = Math.max(
        28,
        labelMaxInBand(x, band, centerGap, hardLabelCap),
      );
      nodes.push({ ...repo, x, y, r: REPO_R, kind: 'repo', labelH: repoLabelH, labelMax });
    });
    return nodes;
  }

  const nodes = [
    ...placeColumn(publicRepos, leftBand).map((n) => ({ ...n, hubId: 'hub-public' })),
    ...placeColumn(privateRepos, rightBand).map((n) => ({ ...n, hubId: 'hub-private' })),
  ];

  const edges = [];
  for (const hub of hubs) {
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
    const repoLabelBottom = node.y + node.r + (node.labelH ?? repoLabelH);
    edges.push({
      id: node.id,
      kind: 'repo',
      paused: !!node.paused,
      interactive: false,
      d: curve(hub.x, hub.y - hub.r, node.x, repoLabelBottom),
      i,
    });
  });

  return { local, hubs, nodes, edges, scale };
}

function curve(x1, y1, x2, y2) {
  const mid = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`;
}
