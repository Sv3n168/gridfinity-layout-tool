/**
 * Follows the PrintForge hub's default printer while embedded: the bridge
 * dispatches `pf:bed` ({ detail: { x, y } }, mm). The hub owns the build
 * volume, so it becomes the default for new layouts and the open layout's bed.
 * A layout whose baseplate was never configured also gets the dovetail
 * connector, so a plate that splits for that bed snaps back together.
 */

import { DEFAULT_BASEPLATE_PARAMS } from '@/core/baseplateDefaults';
import { useLayoutStore, useSettingsStore } from '@/core/store';

let installed = false;
let hubBed: { x: number; y: number } | null = null;

export function applyHubBed(x: number, y: number): void {
  hubBed = { x, y };
  const size = Math.round(x);
  const depth = Math.round(y);
  const settings = useSettingsStore.getState();
  if (
    settings.settings.defaultPrintBedSize !== size ||
    settings.settings.defaultPrintBedDepth !== depth
  ) {
    settings.updateSettings({ defaultPrintBedSize: size, defaultPrintBedDepth: depth });
  }
  const layout = useLayoutStore.getState();
  if (layout.layout.printBedSize !== size || (layout.layout.printBedDepth ?? size) !== depth) {
    layout.setPrintBedSize(size, depth);
  }
  if (useLayoutStore.getState().layout.baseplateParams === undefined) {
    useLayoutStore
      .getState()
      .setBaseplateParams({ ...DEFAULT_BASEPLATE_PARAMS, connectorNubs: true });
  }
}

export function installHubBed(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('pf:bed', (event) => {
    const d = (event as CustomEvent<{ x?: unknown; y?: unknown }>).detail;
    if (typeof d.x !== 'number' || typeof d.y !== 'number' || !(d.x > 0) || !(d.y > 0)) return;
    applyHubBed(d.x, d.y);
  });
  // A layout opened later inside the tool gets the hub's bed too.
  useLayoutStore.subscribe((state, prev) => {
    if (hubBed !== null && state.activeLayoutId !== prev.activeLayoutId)
      applyHubBed(hubBed.x, hubBed.y);
  });
}
