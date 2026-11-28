/**
 * Decide which Destinations hub a repo hangs under.
 * Public remotes → Public hub; everything else → Private (so unknowns still appear).
 *
 * @param {string | undefined} visibility  'public' | 'private' | 'unknown' | …
 * @returns {'public' | 'private'}
 */
export function assignRepoHub(visibility) {
  if (visibility === 'public') return 'public';
  return 'private';
}
