import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCAL_WORK_BATCH,
  nameOf,
  needsWork,
  normalizeWorkRow,
  orderWorkRows,
  workLine,
} from '../src/lib/localWork.js';

describe('local work normalization', () => {
  const repos = [
    { path: '/Users/me/code/northwind', name: 'Northwind' },
    { path: '/Users/me/code/notebook', name: 'Notebook' },
  ];

  it('parses IPC tuple [path, status]', () => {
    const row = normalizeWorkRow(
      ['/Users/me/code/northwind', { ahead: 2, dirty: 1, branch: 'main' }],
      repos,
    );
    assert.equal(row.path, '/Users/me/code/northwind');
    assert.equal(row.name, 'Northwind');
    assert.equal(row.ahead, 2);
    assert.equal(row.dirty, 1);
    assert.equal(row.branch, 'main');
  });

  it('parses { path, status } objects', () => {
    const row = normalizeWorkRow(
      { path: '/Users/me/code/notebook', status: { behind: 1, branch: 'dev' } },
      repos,
    );
    assert.equal(row.name, 'Notebook');
    assert.equal(row.behind, 1);
    assert.equal(row.branch, 'dev');
  });

  it('parses flat status objects and falls back to path basename', () => {
    const row = normalizeWorkRow({
      path: '/tmp/orphan',
      ahead: 0,
      dirty: 3,
      staged: 1,
      branch: 'feat',
    });
    assert.equal(row.name, 'orphan');
    assert.equal(row.dirty, 3);
    assert.equal(row.staged, 1);
    assert.ok(needsWork(row));
  });

  it('returns null for empty / invalid rows', () => {
    assert.equal(normalizeWorkRow(null), null);
    assert.equal(normalizeWorkRow([]), null);
    assert.equal(normalizeWorkRow({}), null);
  });

  it('orders open work before clean repos', () => {
    const rows = orderWorkRows([
      normalizeWorkRow(['/a/clean', { ahead: 0, dirty: 0, branch: 'main' }], [
        { path: '/a/clean', name: 'clean' },
      ]),
      normalizeWorkRow(['/a/open', { ahead: 1, dirty: 0, branch: 'main' }], [
        { path: '/a/open', name: 'open' },
      ]),
      normalizeWorkRow(['/a/alpha', { ahead: 0, dirty: 2, branch: 'main' }], [
        { path: '/a/alpha', name: 'alpha' },
      ]),
    ]);
    assert.deepEqual(
      rows.map((r) => r.name),
      ['alpha', 'open', 'clean'],
    );
  });

  it('formats work lines for the list', () => {
    assert.equal(
      workLine({ branch: 'main', ahead: 2, behind: 1, dirty: 3, staged: 0 }),
      'main · 2 ahead · 1 behind · 3 dirty',
    );
    assert.equal(workLine({ branch: 'main', ahead: 0, behind: 0, dirty: 0, staged: 0 }), 'main · Clean');
    assert.equal(workLine({ ahead: 0, behind: 0, dirty: 0, staged: 0 }), 'Clean');
  });

  it('keeps basename helper and batch cap stable', () => {
    assert.equal(nameOf('/Users/me/code/GitAssist'), 'GitAssist');
    assert.equal(LOCAL_WORK_BATCH, 40);
  });

  it('UI batch cap matches the Rust IPC cap documented in pathutil', () => {
    // Keep in sync with app/src-tauri/src/pathutil.rs MAX_REPO_BATCH.
    assert.equal(LOCAL_WORK_BATCH, 40);
  });
});
