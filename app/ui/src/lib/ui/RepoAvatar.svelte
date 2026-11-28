<script>
  import Icon from './Icon.svelte';

  /**
   * Cascade: local app icon → GitHub user/org profile → glyph.
   */
  let { login = '', owner = 'unknown', size = 28, src: appSrc = '', round = false } = $props();
  /** @type {'app' | 'github' | 'glyph'} */
  let stage = $state('glyph');

  const githubSrc = $derived(
    login ? `https://github.com/${encodeURIComponent(login)}.png?size=${Math.max(64, size * 2)}` : '',
  );

  $effect(() => {
    appSrc;
    login;
    if (appSrc) stage = 'app';
    else if (githubSrc) stage = 'github';
    else stage = 'glyph';
  });

  const activeSrc = $derived(stage === 'app' ? appSrc : stage === 'github' ? githubSrc : '');

  function onError() {
    if (stage === 'app' && githubSrc) {
      stage = 'github';
      return;
    }
    stage = 'glyph';
  }

  const glyph = $derived(owner === 'organization' ? 'building' : owner === 'personal' ? 'user' : 'folder');
</script>

{#if activeSrc}
  <img
    class="repo-avatar"
    class:round
    src={activeSrc}
    alt=""
    width={size}
    height={size}
    onerror={onError}
  />
{:else}
  <span class="repo-avatar fallback" class:round style="width:{size}px;height:{size}px">
    <Icon name={glyph} size={Math.round(size * 0.5)} />
  </span>
{/if}

<style>
  .repo-avatar {
    border-radius: 8px;
    flex: none;
    object-fit: cover;
    background: var(--panel-3);
  }
  .repo-avatar.round {
    border-radius: 50%;
  }
  .fallback {
    display: grid;
    place-items: center;
    color: var(--muted);
  }
</style>
