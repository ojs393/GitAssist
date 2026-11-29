import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lineDiff } from '../src/lib/diff.js';
import { SAMPLES, SAMPLE_TITLES } from '../src/lib/api.js';
import { preview as mockPreview } from './mock-preview.js';

describe('commit preview result view', () => {
  it('has samples for every rules hub tab', () => {
    for (const id of ['commit', 'docs_commit', 'merge', 'pr_create', 'pr_update', 'pr_comment', 'review', 'issue']) {
      assert.ok(SAMPLES[id], `missing sample for ${id}`);
      assert.ok(SAMPLES[id].length > 0);
    }
    assert.ok(SAMPLE_TITLES.pr_create);
    assert.ok(SAMPLE_TITLES.issue);
  });

  it('preview result is the cleaned body that will ship, not the dirty sample', () => {
    const sample = SAMPLES.commit;
    assert.match(sample, /Co-Authored-By/i);
    const result = mockPreview({
      strip: true,
      title: null,
      body: sample,
    });
    assert.equal(result.changed, true);
    assert.doesNotMatch(result.body, /Co-Authored-By/i);
    assert.doesNotMatch(result.body, /Generated with/i);
    assert.match(result.body, /feat: add retry/);
    // Diff still exposes removals for the Changes tab.
    const diff = lineDiff(sample, result.body);
    assert.ok(diff.some((l) => l.kind === 'del'));
    assert.ok(diff.every((l) => l.kind !== 'add' || !/Co-Authored/i.test(l.text)));
  });

  it('unchanged clean sample reports no change', () => {
    const body = 'fix: tidy docs\n\nWhy:\nKeep the README accurate.';
    const result = mockPreview({ strip: true, title: null, body });
    assert.equal(result.changed, false);
    assert.equal(result.body, body);
    assert.equal(lineDiff(body, result.body).every((l) => l.kind === 'same'), true);
  });
});
