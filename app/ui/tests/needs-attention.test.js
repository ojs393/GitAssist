import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildAttentionAlerts, attentionCount, buildWorkAttention } from '../src/lib/needsAttention.js';

describe('buildAttentionAlerts', () => {
  it('hides the section when nothing is open', () => {
    assert.deepEqual(buildAttentionAlerts(null), []);
    assert.deepEqual(buildAttentionAlerts({ turned_on: false, items: [], adapters: [], repos: [] }), []);
    assert.deepEqual(
      buildAttentionAlerts({
        turned_on: true,
        items: [{ id: 'hooks', state: 'on', label: 'Hooks' }],
        adapters: [{ id: 'cursor', name: 'Cursor', status: 'current' }],
        repos: [{ path: '/x', connected: true }],
      }),
      [],
    );
  });

  it('groups setup, agents, and own-hooks with quick-link targets', () => {
    const alerts = buildAttentionAlerts({
      turned_on: true,
      items: [
        { id: 'shim', state: 'attention', label: 'PATH', summary: 'Missing shim' },
        { id: 'hooks', state: 'on', label: 'Hooks' },
      ],
      adapters: [
        { id: 'cursor', name: 'Cursor', status: 'stale' },
        { id: 'claude', name: 'Claude', status: 'not_detected' },
        { id: 'codex', name: 'Codex', status: 'not_applied' },
      ],
      repos: [
        { path: '/Users/me/code/HuskyApp', connected: false },
        { path: '/Users/me/code/Ok', connected: true },
      ],
    });

    assert.equal(alerts.length, 3);
    assert.equal(alerts[0].key, 'setup');
    assert.equal(alerts[0].items[0].action, 'fix');
    assert.equal(alerts[0].items[0].href.section, 'settings');
    assert.equal(alerts[0].items[0].popup, 'info');

    assert.equal(alerts[1].key, 'agents');
    assert.equal(alerts[1].count, 2);
    assert.ok(alerts[1].items.every((i) => i.action === 'apply' && i.popup === 'agent'));

    assert.equal(alerts[2].key, 'hooks');
    assert.equal(alerts[2].items[0].title, 'HuskyApp');
    assert.equal(alerts[2].items[0].action, 'connect');
    assert.equal(alerts[2].items[0].href.opts.tab, 'work');

    assert.equal(attentionCount(alerts), 4);
  });

  it('does not invent alerts from not_detected agents alone', () => {
    const alerts = buildAttentionAlerts({
      turned_on: true,
      items: [],
      adapters: [{ id: 'x', name: 'X', status: 'not_detected' }],
      repos: [],
    });
    assert.deepEqual(alerts, []);
  });

  it('buildWorkAttention only returns a group when repos have open work', () => {
    assert.equal(buildWorkAttention([]), null);
    assert.equal(buildWorkAttention([{ path: '/a', dirty: 0, ahead: 0 }]), null);
    const g = buildWorkAttention([
      { path: '/Users/me/code/A', name: 'A', ahead: 2, dirty: 1 },
      { path: '/Users/me/code/B', dirty: 0 },
    ]);
    assert.equal(g.key, 'work');
    assert.equal(g.count, 1);
    assert.equal(g.items[0].href.opts.tab, 'work');
  });
});
