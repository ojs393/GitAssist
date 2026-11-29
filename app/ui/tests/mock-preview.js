/** Lightweight stand-in for the Tauri preview command used by preview-result tests. */
export function preview({ strip = true, title = null, body = '' }) {
  const lines = String(body).replace(/\r/g, '').split('\n');
  const kept = strip
    ? lines.filter((l) => !/co-authored-by|generated with|made with|^\s*\u{1F916}/iu.test(l))
    : lines;
  const out = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const findings = [];
  if (kept.length !== lines.length) {
    findings.push({
      rule: 'strip_trailers',
      mode: 'fix',
      message: `GitAssist [commit] removed ${lines.length - kept.length} co-author/attribution line(s).`,
    });
  }
  return { title, body: out, findings, changed: out !== body };
}
