import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDestinationsGraphRepo, dedupeGraphRepos, takeRecentGraphRepos } from '../src/lib/topology/graphRepos.js';

const user = 'octo';

test('keeps personal and org working copies', () => {
  assert.equal(
    isDestinationsGraphRepo(
      {
        path: '/home/user/code/app',
        slug: 'octo/app',
        avatar_login: 'octo',
        remotes: [{ url: 'https://github.com/octo/app.git' }],
      },
      user,
    ),
    true,
  );
  assert.equal(
    isDestinationsGraphRepo(
      {
        path: '/home/user/work/platform',
        slug: 'acme/platform',
        avatar_login: 'acme',
        remotes: [{ url: 'https://github.com/acme/platform.git' }],
      },
      user,
    ),
    true,
  );
});

test('drops Cemu dependency packages', () => {
  assert.equal(
    isDestinationsGraphRepo(
      {
        path: '/home/user/Downloads/Cemu/dependencies/imgui',
        slug: 'ocornut/imgui',
        avatar_login: 'ocornut',
        remotes: [{ url: 'https://github.com/ocornut/imgui.git' }],
      },
      user,
    ),
    false,
  );
  assert.equal(
    isDestinationsGraphRepo(
      {
        path: '/home/user/Downloads/Cemu',
        slug: 'cemu-project/Cemu',
        avatar_login: 'cemu-project',
        remotes: [{ url: 'https://github.com/cemu-project/Cemu.git' }],
      },
      user,
    ),
    false,
  );
});

test('drops worktrees and temp clones', () => {
  assert.equal(
    isDestinationsGraphRepo(
      { path: '/home/user/code/app/.worktrees/x', slug: 'octo/app', avatar_login: 'octo' },
      user,
    ),
    false,
  );
  assert.equal(
    isDestinationsGraphRepo(
      { path: '/private/tmp/scratch-clean', slug: 'acme/platform', last_push: 1 },
      user,
    ),
    false,
  );
});

test('dedupes by slug keeping newer activity', () => {
  const out = dedupeGraphRepos([
    { path: '/a', slug: 'octo/app', last_push: 10 },
    { path: '/b', slug: 'octo/app', last_push: 20 },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].path, '/b');
});

test('takeRecentGraphRepos caps at 15 newest', () => {
  const repos = Array.from({ length: 20 }, (_, i) => ({
    path: `/r/${i}`,
    slug: `octo/r${i}`,
    last_push: i,
  }));
  const out = takeRecentGraphRepos(repos, 15);
  assert.equal(out.length, 15);
  assert.equal(out[0].last_push, 19);
  assert.equal(out[14].last_push, 5);
});
