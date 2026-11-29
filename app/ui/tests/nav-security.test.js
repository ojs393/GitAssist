import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAV, RULES_HUBS } from '../src/lib/api.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('security posture files', () => {
  it('CSP blocks frames, workers, and media', () => {
    const conf = JSON.parse(
      readFileSync(join(root, 'app/src-tauri/tauri.conf.json'), 'utf8'),
    );
    const csp = conf.app.security.csp;
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /frame-src 'none'/);
    assert.match(csp, /worker-src 'none'/);
    assert.match(csp, /child-src 'none'/);
    assert.match(csp, /media-src 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.equal(conf.app.security.freezePrototype, true);
  });

  it('webview capabilities grant no filesystem or shell', () => {
    const caps = JSON.parse(
      readFileSync(join(root, 'app/src-tauri/capabilities/default.json'), 'utf8'),
    );
    assert.deepEqual(caps.permissions, []);
    assert.match(caps.description, /No filesystem|no file system/i);
  });

  it('Settings is a labeled nav tab, hubs stay sized 3 and 5', () => {
    assert.ok(NAV.some((n) => n.id === 'settings' && n.label === 'Settings'));
    assert.equal(RULES_HUBS.commits.children.length, 3);
    assert.equal(RULES_HUBS.prs.children.length, 5);
  });
});
