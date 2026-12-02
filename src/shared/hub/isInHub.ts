/**
 * True while the tool runs inside the PrintForge hub. The bridge sets the
 * attribute synchronously before the app's modules run, so a render-time read
 * is stable for the page's lifetime.
 */
export function isInHub(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute('data-pf-hub');
}
