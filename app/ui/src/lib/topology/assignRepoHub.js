/**
 * Decide which Destinations hub a repo hangs under.
 *
 * Public repos always map to "public". Everything else currently maps to
 * "private" so unknown/local clones still appear on the graph.
 *
 * TODO: tune this — e.g. send `unknown` to a third bucket, or hide repos
 * without a GitHub visibility until lookup finishes.
 *
 * @param {string | undefined} visibility  'public' | 'private' | 'unknown' | …
 * @returns {'public' | 'private'}
 */
export function assignRepoHub(visibility) {
  // Your 5–10 lines: map visibility → hub id.
  if (visibility === 'public') return 'public';
  return 'private';
}
