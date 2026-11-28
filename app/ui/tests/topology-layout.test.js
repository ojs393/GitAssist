import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutTopology, layoutRepoTopology, hubForVisibility, LOCAL_LABEL_H } from '../src/lib/topology/layout.js';
import { assignRepoHub } from '../src/lib/topology/assignRepoHub.js';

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
  const lastBottom = Math.max(...L.nodes.map((n) => n.y + n.r + LOCAL_LABEL_H));
  const localTop = L.local.y - L.local.r;
  assert.ok(lastBottom <= localTop - 8, `lastBottom=${lastBottom} localTop=${localTop}`);
});

test('very short viewport keeps destinations above local', () => {
  const dests = Array.from({ length: 12 }, (_, i) => ({ id: String(i), label: `r${i}`, paused: false }));
  const L = layoutTopology({ width: 400, height: 300, destinations: dests });
  const lastBottom = Math.max(...L.nodes.map((n) => n.y + n.r + LOCAL_LABEL_H));
  const localTop = L.local.y - L.local.r;
  assert.ok(lastBottom <= localTop - 8, `lastBottom=${lastBottom} localTop=${localTop}`);
  assert.ok(L.local.y + L.local.r + LOCAL_LABEL_H <= 300 + 0.01);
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
  const labelBottom = pub.y + pub.r + LOCAL_LABEL_H;
  assert.ok(repoEdge.d.includes(String(Math.round(labelBottom))) || repoEdge.d.includes(String(labelBottom)));
  const hubEdge = L.edges.find((e) => e.id === 'local-hub-public');
  const hubLabelBottom = hub.y + hub.r + hub.labelH;
  assert.ok(hubEdge.d.includes(String(Math.round(hubLabelBottom))) || hubEdge.d.includes(String(hubLabelBottom)));
  assert.ok(pub.y + pub.r + LOCAL_LABEL_H <= hub.y - hub.r - 4, 'repo name must clear hub glyph');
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
    const labelBottom = L.local.y + L.local.r + LOCAL_LABEL_H;
    assert.ok(labelBottom <= height + 0.01, `h=${height} labelBottom=${labelBottom}`);
    assert.ok(L.local.y - L.local.r >= 0, `h=${height} local top clipped`);
    for (const hub of L.hubs) {
      const hubLabelBottom = hub.y + hub.r + (hub.labelH ?? LOCAL_LABEL_H);
      assert.ok(hubLabelBottom <= L.local.y - L.local.r - 4, `h=${height} hub label overlaps local`);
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
      const nameBottom = n.y + n.r + LOCAL_LABEL_H;
      assert.ok(iconTop >= 8, `h=${height} ${n.id} iconTop=${iconTop}`);
      assert.ok(nameBottom <= height - 8, `h=${height} ${n.id} nameBottom=${nameBottom}`);
    }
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
