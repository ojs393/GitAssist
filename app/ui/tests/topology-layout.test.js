import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutTopology, layoutRepoTopology, hubForVisibility, layoutScale } from '../src/lib/topology/layout.js';
import { assignRepoHub } from '../src/lib/topology/assignRepoHub.js';

const nameBottom = (n) => n.y + n.r + (n.labelH ?? 22);
const localLabelBottom = (L) => L.local.y + L.local.r + (L.local.labelH ?? 22);

test('one destination centers above local', () => {
  const L = layoutTopology({
    width: 800, height: 500,
    destinations: [{ id: 'a', label: 'pub', paused: false }],
  });
  assert.ok(Math.abs(L.local.x - 400) < 1);
  assert.ok(Math.abs(L.nodes[0].x - 400) < 1);
  assert.ok(L.nodes[0].y < L.local.y);
  assert.equal(L.edges.length, 1);
});

test('many destinations wrap to second row', () => {
  const dests = Array.from({ length: 12 }, (_, i) => ({ id: String(i), label: `r${i}`, paused: false }));
  const L = layoutTopology({ width: 400, height: 600, destinations: dests });
  const ys = new Set(L.nodes.map((n) => Math.round(n.y)));
  assert.ok(ys.size >= 2);
});

test('short viewport compresses rows clear of local', () => {
  const dests = Array.from({ length: 12 }, (_, i) => ({ id: String(i), label: `r${i}`, paused: false }));
  const L = layoutTopology({ width: 400, height: 420, destinations: dests });
  const ys = new Set(L.nodes.map((n) => Math.round(n.y)));
  assert.ok(ys.size >= 2);
  const lastBottom = Math.max(...L.nodes.map(nameBottom));
  const localTop = L.local.y - L.local.r;
  assert.ok(lastBottom <= localTop - 4, `lastBottom=${lastBottom} localTop=${localTop}`);
});

test('very short viewport keeps destinations above local', () => {
  const dests = Array.from({ length: 12 }, (_, i) => ({ id: String(i), label: `r${i}`, paused: false }));
  const L = layoutTopology({ width: 400, height: 300, destinations: dests });
  const lastBottom = Math.max(...L.nodes.map(nameBottom));
  const localTop = L.local.y - L.local.r;
  assert.ok(lastBottom <= localTop - 2, `lastBottom=${lastBottom} localTop=${localTop}`);
  assert.ok(localLabelBottom(L) <= 300 + 0.01);
});

test('edges stop at label bottoms not through names', () => {
  const L = layoutRepoTopology({
    width: 900,
    height: 640,
    repos: [
      { id: 'p1', label: 'pub', visibility: 'public' },
      { id: 'v1', label: 'priv', visibility: 'private' },
    ],
  });
  const pub = L.nodes.find((n) => n.id === 'p1');
  const hub = L.hubs.find((h) => h.visibility === 'public');
  const repoEdge = L.edges.find((e) => e.id === 'p1');
  const labelBottom = nameBottom(pub);
  assert.ok(repoEdge.d.includes(String(Math.round(labelBottom))) || repoEdge.d.includes(String(labelBottom)));
  const hubEdge = L.edges.find((e) => e.id === 'local-hub-public');
  const hubLabelBottom = hub.y + hub.r + hub.labelH;
  assert.ok(hubEdge.d.includes(String(Math.round(hubLabelBottom))) || hubEdge.d.includes(String(hubLabelBottom)));
  assert.ok(nameBottom(pub) <= hub.y - hub.r - 2, 'repo name must clear hub glyph');
});

test('This machine label stays inside the frame', () => {
  for (const height of [300, 380, 480, 640]) {
    const L = layoutRepoTopology({
      width: 900,
      height,
      repos: [
        { id: 'p1', label: 'pub', visibility: 'public' },
        { id: 'v1', label: 'priv', visibility: 'private' },
      ],
    });
    assert.ok(localLabelBottom(L) <= height + 0.01, `h=${height} labelBottom=${localLabelBottom(L)}`);
    assert.ok(L.local.y - L.local.r >= 0, `h=${height} local top clipped`);
    for (const hub of L.hubs) {
      const hubLabelBottom = hub.y + hub.r + (hub.labelH ?? 22);
      assert.ok(hubLabelBottom <= L.local.y - L.local.r - 2, `h=${height} hub label overlaps local`);
    }
  }
});

test('repo icons and names clear the top of the frame', () => {
  for (const height of [380, 480, 640, 720]) {
    const L = layoutRepoTopology({
      width: 900,
      height,
      repos: [
        { id: 'p1', label: 'CyberControl', visibility: 'public' },
        { id: 'p2', label: 'GitAssist', visibility: 'public' },
        { id: 'v1', label: 'Scrye', visibility: 'private' },
        { id: 'v2', label: 'Nexus', visibility: 'private' },
      ],
    });
    for (const n of L.nodes) {
      const iconTop = n.y - n.r;
      assert.ok(iconTop >= 6, `h=${height} ${n.id} iconTop=${iconTop}`);
      assert.ok(nameBottom(n) <= height - 6, `h=${height} ${n.id} nameBottom=${nameBottom(n)}`);
    }
  }
});

test('narrow window shrinks icons so faces and labels do not overlap', () => {
  const repos = [
    { id: 'p1', label: 'Archer', visibility: 'public' },
    { id: 'p2', label: 'CookieMonster', visibility: 'public' },
    { id: 'p3', label: 'app', visibility: 'public' },
    { id: 'v1', label: 'Archer', visibility: 'private' },
    { id: 'v2', label: 'CookieMonster', visibility: 'private' },
    { id: 'v3', label: 'app', visibility: 'private' },
  ];
  const L = layoutRepoTopology({ width: 360, height: 520, repos });
  assert.ok(L.scale < 0.75, `scale=${L.scale}`);
  assert.ok(L.nodes.every((n) => n.r <= 20), `radii too big: ${L.nodes.map((n) => n.r)}`);
  const byRow = new Map();
  for (const n of L.nodes) {
    const key = `${n.visibility}:${Math.round(n.y)}`;
    if (!byRow.has(key)) byRow.set(key, []);
    byRow.get(key).push(n);
  }
  for (const row of byRow.values()) {
    row.sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) {
      const gap = row[i].x - row[i - 1].x;
      assert.ok(gap >= row[i].r + row[i - 1].r + 4, `icons overlap gap=${gap}`);
      const labelSpan = (row[i - 1].labelMax + row[i].labelMax) / 2;
      assert.ok(gap + 1 >= labelSpan * 0.85, `labels overlap gap=${gap} labelSpan=${labelSpan}`);
    }
  }
  assert.ok(layoutScale(360, 520) < layoutScale(900, 520));
});

test('labels never cross the Public/Private midline at common sizes', () => {
  const repos = [
    { id: 'p1', label: 'app', visibility: 'public' },
    { id: 'p2', label: 'Archer', visibility: 'public' },
    { id: 'p3', label: 'CookieMonster', visibility: 'public' },
    { id: 'v1', label: 'app', visibility: 'private' },
    { id: 'v2', label: 'Archer', visibility: 'private' },
    { id: 'v3', label: 'CookieMonster', visibility: 'private' },
    { id: 'v4', label: 'platform-long', visibility: 'private' },
  ];
  for (const [width, height] of [
    [320, 220],
    [390, 280],
    [520, 360],
    [720, 420],
    [900, 520],
    [1100, 560],
    [900, 300],
  ]) {
    const L = layoutRepoTopology({ width, height, repos });
    const mid = width / 2;
    for (const n of L.nodes) {
      const half = (n.labelMax || 0) / 2;
      if (n.visibility === 'public') {
        assert.ok(n.x + half <= mid - 1, `${width}x${height} ${n.label} past mid`);
      } else {
        assert.ok(n.x - half >= mid + 1, `${width}x${height} ${n.label} past mid`);
      }
      const hub = L.hubs.find((h) => h.visibility === (n.visibility === 'public' ? 'public' : 'private'));
      assert.ok(nameBottom(n) <= hub.y - hub.r - 0.5, `${width}x${height} ${n.label} covers hub`);
    }
    assert.ok(localLabelBottom(L) <= height + 0.5, `${width}x${height} local clipped`);
  }
});

test('repo topology puts Public/Private between repos and local', () => {
  const repos = [
    { id: 'p1', label: 'pub-a', visibility: 'public' },
    { id: 'p2', label: 'pub-b', visibility: 'public' },
    { id: 'v1', label: 'priv-a', visibility: 'private' },
    { id: 'v2', label: 'priv-b', visibility: 'private' },
  ];
  const L = layoutRepoTopology({ width: 900, height: 640, repos });
  assert.equal(L.hubs.length, 2);
  assert.equal(L.nodes.length, 4);
  const pubHub = L.hubs.find((h) => h.visibility === 'public');
  const privHub = L.hubs.find((h) => h.visibility === 'private');
  assert.ok(pubHub && privHub);
  assert.ok(pubHub.y < L.local.y);
  assert.ok(privHub.y < L.local.y);
  for (const n of L.nodes) {
    assert.ok(n.y < pubHub.y, `repo ${n.id} should sit above hubs`);
  }
  // local → hubs + hub → each repo
  assert.equal(L.edges.length, 2 + 4);
  assert.ok(L.edges.every((e) => typeof e.d === 'string' && e.d.startsWith('M ')));
  // Local→hub edges end below the hub label, not through the glyph.
  const localEdge = L.edges.find((e) => e.id === 'local-hub-public');
  assert.ok(localEdge.d.includes(String(Math.round(pubHub.y + pubHub.r + pubHub.labelH))) || localEdge.d.includes(String(pubHub.y + pubHub.r + pubHub.labelH)));
});

test('assignRepoHub matches layout hubForVisibility for public/private', () => {
  assert.equal(assignRepoHub('public'), hubForVisibility('public'));
  assert.equal(assignRepoHub('private'), hubForVisibility('private'));
});

test('fullscreen canvas does not balloon repo avatars over labels', () => {
  assert.ok(layoutScale(1400, 900) <= 0.92);
  assert.ok(layoutScale(900, 520) <= 0.92);
  const L = layoutRepoTopology({
    width: 1080,
    height: 580,
    repos: [
      { id: 'p1', label: 'CyberControl', visibility: 'public' },
      { id: 'p2', label: 'GitAssist', visibility: 'public' },
      { id: 'p3', label: 'Elevar', visibility: 'public' },
      { id: 'v1', label: 'Scrye', visibility: 'private' },
      { id: 'v2', label: 'Nexus', visibility: 'private' },
      { id: 'v3', label: 'Archer', visibility: 'private' },
    ],
  });
  assert.ok(L.nodes.every((n) => n.r <= 26), `radii too big: ${L.nodes.map((n) => n.r)}`);
  const byRow = new Map();
  for (const n of L.nodes) {
    const key = `${n.visibility}:${Math.round(n.y)}`;
    if (!byRow.has(key)) byRow.set(key, []);
    byRow.get(key).push(n);
  }
  for (const row of byRow.values()) {
    row.sort((a, b) => a.x - b.x);
    for (let i = 1; i < row.length; i++) {
      const gap = row[i].x - row[i - 1].x;
      assert.ok(gap >= row[i].r + row[i - 1].r + 2, `fullscreen icons overlap gap=${gap}`);
    }
  }
  for (const n of L.nodes) {
    const hub = L.hubs.find((h) => h.visibility === (n.visibility === 'public' ? 'public' : 'private'));
    assert.ok(nameBottom(n) <= hub.y - hub.r - 0.5, `${n.label} covers hub`);
  }
});
