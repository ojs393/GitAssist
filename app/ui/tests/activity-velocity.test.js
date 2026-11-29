import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  eventKind,
  inferAgent,
  rollupByRepo,
  weekTotals,
  whoLabel,
  diffLabel,
} from '../src/lib/activityVelocity.js';

const now = Math.floor(Date.now() / 1000);
const since = now - 7 * 24 * 3600;

describe('activityVelocity', () => {
  it('classifies commits and PRs from tab/source', () => {
    assert.equal(eventKind({ tab: 'commit' }), 'commit');
    assert.equal(eventKind({ tab: 'pr_create' }), 'pr_open');
    assert.equal(eventKind({ tab: 'merge', source: 'gh' }), 'pr_merge');
    assert.equal(eventKind({ tab: 'pr_update' }), 'pr');
  });

  it('infers agent from messages when field is empty', () => {
    assert.equal(inferAgent({ agent: 'cursor' }), 'cursor');
    assert.equal(
      inferAgent({ messages: ['GitAssist [commit] removed 2 agent co-author lines.'] }),
      'agent',
    );
    assert.equal(
      inferAgent({ messages: ['Generated with Claude Code'] }),
      'claude',
    );
  });

  it('rolls up commits, PRs, who, and diff stats per repo', () => {
    const rows = rollupByRepo(
      [
        {
          ts: now - 10,
          repo: '/x/northwind',
          tab: 'commit',
          outcome: 'fixed',
          author: 'octo',
          agent: 'cursor',
          files: 3,
          additions: 40,
          deletions: 2,
          messages: [],
        },
        {
          ts: now - 20,
          repo: '/x/northwind',
          tab: 'pr_create',
          source: 'gh',
          outcome: 'clean',
          author: 'octo',
          files: 0,
          additions: 0,
          deletions: 0,
          messages: [],
        },
        {
          ts: now - 30,
          repo: '/x/northwind',
          tab: 'merge',
          source: 'gh',
          outcome: 'clean',
          author: 'octo',
          messages: [],
        },
        {
          ts: now - 40,
          repo: '/x/harbor',
          tab: 'commit',
          outcome: 'blocked',
          author: 'ada',
          messages: ['Claude Code'],
          files: 1,
          additions: 5,
          deletions: 1,
        },
        {
          ts: since - 100,
          repo: '/x/old',
          tab: 'commit',
          outcome: 'fixed',
          messages: [],
        },
      ],
      since,
    );

    assert.equal(rows.length, 2);
    const nw = rows.find((r) => r.name === 'northwind');
    assert.equal(nw.commits, 1);
    assert.equal(nw.prsOpened, 1);
    assert.equal(nw.prsMerged, 1);
    assert.equal(nw.files, 3);
    assert.equal(nw.additions, 40);
    assert.equal(nw.deletions, 2);
    assert.deepEqual(nw.topAuthors, [{ id: 'octo', count: 3 }]);
    assert.equal(nw.topAgents[0].id, 'cursor');

    const hb = rows.find((r) => r.name === 'harbor');
    assert.equal(hb.blocked, 1);
    assert.equal(hb.topAgents[0].id, 'claude');

    const totals = weekTotals(rows);
    assert.equal(totals.commits, 2);
    assert.equal(totals.prsOpened, 1);
    assert.equal(totals.prsMerged, 1);
    assert.equal(totals.additions, 45);
  });

  it('formats who and diff labels for the feed', () => {
    assert.equal(whoLabel({ author: 'octo', agent: 'cursor' }), 'octo · cursor');
    assert.equal(diffLabel({ files: 2, additions: 10, deletions: 3 }), '2 files · +10/−3');
    assert.equal(diffLabel({}), '');
  });
});
