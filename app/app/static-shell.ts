/**
 * The static shell of `index.html` (board Loading A): inline HTML and CSS of the three panes, so
 * the panes show before the JavaScript runs. The app removes it when the frame renders its own
 * panes. A page with no static shell (a test or a story) does not change.
 */
export function removeStaticShell(doc: Document): boolean {
  const shell = doc.getElementById('kiln-boot')
  if (shell === null) return false
  shell.remove()
  doc.getElementById('kiln-boot-style')?.remove()
  return true
}
