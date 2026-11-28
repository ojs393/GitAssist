import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isDestinationsGraphRepo,
  dedupeGraphRepos,
  takeRecentGraphRepos,
  isDualPublishRepo,
  expandReposForGraph,
  GRAPH_REPO_LIMIT,
  graphIdentityKey,
} from '../src/lib/topology/graphRepos.js';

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

test('dedupes identical remote sets keeping newer activity', () => {
  const out = dedupeGraphRepos([
    {
      path: '/a',
      slug: 'octo/app',
      last_push: 10,
      remotes: [{ name: 'origin', url: 'https://github.com/octo/app.git' }],
    },
    {
      path: '/b',
      slug: 'octo/app',
      last_push: 20,
      remotes: [{ name: 'origin', url: 'https://github.com/octo/app.git' }],
    },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].path, '/b');
});

test('keeps MamaDirect separate from Archer when remotes differ', () => {
  const archer = {
    path: '/Documents/Archer',
    slug: 'octo/Archer',
    last_push: 50,
    remotes: [
      { name: 'origin', url: 'git@github.com:octo/Archer.git' },
      { name: 'private', url: 'git@github.com:octo/ARCHER-PRIVATE.git' },
    ],
    graph_hubs: ['public', 'private'],
  };
  const mama = {
    path: '/Documents/MamaDirect',
    slug: 'octo/Archer', // same origin slug — must NOT collapse into Archer
    last_push: 40,
    remotes: [
      { name: 'origin', url: 'https://github.com/octo/Archer.git' },
      { name: 'oliwoods', url: 'https://github.com/OliWoods-Org/MamaDirect.git' },
    ],
  };
  assert.notEqual(graphIdentityKey(archer), graphIdentityKey(mama));
  const out = dedupeGraphRepos([archer, mama]);
  assert.equal(out.length, 2);
  assert.ok(out.some((r) => r.path === mama.path));
  assert.ok(out.some((r) => r.path === archer.path));
});

test('takeRecentGraphRepos defaults to last 15 by publish activity', () => {
  const repos = Array.from({ length: 25 }, (_, i) => ({
    path: `/r/${i}`,
    slug: `octo/r${i}`,
    last_push: i,
    remotes: [{ name: 'origin', url: `https://github.com/octo/r${i}.git` }],
  }));
  const out = takeRecentGraphRepos(repos);
  assert.equal(GRAPH_REPO_LIMIT, 15);
  assert.equal(out.length, 15);
  assert.equal(out[0].last_push, 24);
  assert.equal(out[14].last_push, 10);
});

test('old pushes still rank when recent commits have no publish', () => {
  const oldPush = {
    path: '/Documents/GRAIL',
    slug: 'OliWoods-Org/grail-web',
    last_push: 100,
    last_commit: 100,
    remotes: [{ name: 'origin', url: 'https://github.com/OliWoods-Org/grail-web.git' }],
  };
  const noisy = Array.from({ length: 20 }, (_, i) => ({
    path: `/local/${i}`,
    slug: `octo/local${i}`,
    last_commit: 1000 + i,
    last_push: null,
    last_sync: null,
    remotes: [{ name: 'origin', url: `https://github.com/octo/local${i}.git` }],
  }));
  const out = takeRecentGraphRepos([oldPush, ...noisy], 15);
  assert.ok(out.some((r) => r.path === oldPush.path));
  assert.equal(out[0].path, oldPush.path);
});

test('dual-publish remotes stay on the graph ahead of quieter singles', () => {
  const dual = {
    path: '/Documents/CookieMonster',
    slug: 'octo/CookieMonster-MSTR',
    last_push: 1,
    remotes: [
      { name: 'origin', url: 'git@github.com:octo/CookieMonster-MSTR.git' },
      { name: 'public', url: 'git@github.com:octo/CookieMonster.git' },
    ],
    graph_hubs: ['public', 'private'],
  };
  const singles = Array.from({ length: 20 }, (_, i) => ({
    path: `/r/${i}`,
    slug: `octo/r${i}`,
    last_push: 100 + i,
    remotes: [{ name: 'origin', url: `git@github.com:octo/r${i}.git` }],
  }));
  assert.equal(isDualPublishRepo(dual), true);
  const out = takeRecentGraphRepos([dual, ...singles], 15);
  assert.equal(out[0].path, dual.path);
  assert.ok(out.some((r) => r.path === dual.path));
});

test('expandReposForGraph duplicates dual hubs', () => {
  const out = expandReposForGraph([
    {
      path: '/Documents/Archer',
      name: 'Archer',
      visibility: 'public',
      graph_hubs: ['public', 'private'],
    },
    { path: '/r/solo', name: 'solo', visibility: 'private', graph_hubs: ['private'] },
  ]);
  assert.equal(out.length, 3);
  assert.deepEqual(
    out.filter((r) => r.path === '/Documents/Archer').map((r) => r.visibility),
    ['public', 'private'],
  );
});
