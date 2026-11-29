import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityCount,
  activityForTab,
  cleanMsg,
  nextSortMode,
  outcomePriority,
  rankActivity,
  repoName,
  sortLabel,
} from '../src/lib/rulesHubActivity.js';
import { NAV, RULES_HUBS, PAGES, hubForTab } from '../src/lib/api.js';

describe('rules hub navigation', () => {
  it('puts Settings in the center nav with a text label', () => {
    const settings = NAV.find((n) => n.id === 'settings');
    assert.ok(settings);
    assert.equal(settings.label, 'Settings');
    assert.equal(settings.icon, 'gear');
    const ids = NAV.map((n) => n.id);
    assert.ok(ids.indexOf('settings') > ids.indexOf('activity'));
    assert.ok(!NAV.some((n) => n.id === 'settings' && n.target));
  });

  it('keeps Commits hub at 3 setups and PRs hub at 5', () => {
    assert.deepEqual(RULES_HUBS.commits.children, ['commit', 'docs_commit', 'merge']);
    assert.equal(RULES_HUBS.commits.children.length, 3);
    assert.deepEqual(RULES_HUBS.prs.children, [
      'pr_create',
      'pr_update',
      'pr_comment',
      'review',
      'issue',
    ]);
    assert.equal(RULES_HUBS.prs.children.length, 5);
  });

  it('maps detail tabs back to the correct hub', () => {
    assert.equal(hubForTab('commit'), 'commits');
    assert.equal(hubForTab('docs_commit'), 'commits');
    assert.equal(hubForTab('merge'), 'commits');
    assert.equal(hubForTab('pr_create'), 'prs');
    assert.equal(hubForTab('review'), 'prs');
    assert.equal(hubForTab('issue'), 'prs');
    assert.equal(hubForTab('settings'), null);
  });

  it('repos group still exposes Your repos / Branches / Ignore', () => {
    const group = NAV.find((n) => n.id === 'repogroup');
    assert.deepEqual(group.children, ['repos', 'branches', 'ignore']);
    assert.equal(PAGES.repos.label, 'Your repos');
    assert.equal(PAGES.branches.label, 'Branches');
    assert.equal(PAGES.ignore.label, 'Ignore');
  });
});

describe('rules hub activity', () => {
  const entries = [
    { tab: 'commit', ts: 100, outcome: 'fixed', repo: '/a/zebra', messages: ['GitAssist [commit] cleaned'] },
    { tab: 'commit', ts: 200, outcome: 'blocked', repo: '/a/alpha', messages: ['too long'] },
    { tab: 'commit', ts: 150, outcome: 'warned', repo: '/a/beta', messages: ['soft'] },
    { tab: 'pr_create', ts: 300, outcome: 'fixed', repo: '/a/pr', messages: ['ok'] },
    { tab: 'merge', ts: 50, outcome: 'clean', repo: '/a/m', messages: ['fine'] },
  ];

  it('scopes activity to the setup tab', () => {
    assert.equal(activityCount(entries, 'commit'), 3);
    assert.equal(activityCount(entries, 'pr_create'), 1);
    assert.equal(activityCount(entries, 'docs_commit'), 0);
  });

  it('sorts newest first by default and respects limit', () => {
    const rows = activityForTab(entries, 'commit', { mode: 'recent', limit: 2 });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].ts, 200);
    assert.equal(rows[1].ts, 150);
  });

  it('sorts blocked/error before fixed when mode is outcome', () => {
    const rows = activityForTab(entries, 'commit', { mode: 'outcome', limit: 10 });
    assert.deepEqual(
      rows.map((r) => r.outcome),
      ['blocked', 'fixed', 'warned'],
    );
  });

  it('sorts by repo name then recent', () => {
    const rows = activityForTab(entries, 'commit', { mode: 'repo', limit: 10 });
    assert.deepEqual(
      rows.map((r) => repoName(r.repo)),
      ['alpha', 'beta', 'zebra'],
    );
  });

  it('cycles sort modes and labels', () => {
    assert.equal(nextSortMode('recent'), 'outcome');
    assert.equal(nextSortMode('outcome'), 'repo');
    assert.equal(nextSortMode('repo'), 'recent');
    assert.equal(sortLabel('recent'), 'Newest');
    assert.equal(sortLabel('outcome'), 'By outcome');
    assert.equal(sortLabel('repo'), 'By repo');
  });

  it('cleans GitAssist prefixes from messages', () => {
    assert.equal(cleanMsg('GitAssist [commit] removed 2 lines'), 'removed 2 lines');
    assert.equal(cleanMsg('plain'), 'plain');
  });

  it('ranks outcome priorities with blocked first', () => {
    assert.ok(outcomePriority('blocked') < outcomePriority('fixed'));
    assert.ok(outcomePriority('error') < outcomePriority('warned'));
    assert.ok(rankActivity({ ts: 1, outcome: 'blocked' }, { ts: 9, outcome: 'fixed' }, 'outcome') < 0);
  });
});
