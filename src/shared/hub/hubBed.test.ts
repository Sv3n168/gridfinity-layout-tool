// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { useLayoutStore, useSettingsStore } from '@/core/store';
import type { LayoutId } from '@/core/types';
import { installHubBed } from './hubBed';

describe('hubBed', () => {
  it('takes the hub printer as default and as the open layout bed', () => {
    installHubBed();
    window.dispatchEvent(new CustomEvent('pf:bed', { detail: { x: 350, y: 320 } }));
    expect(useSettingsStore.getState().settings.defaultPrintBedSize).toBe(350);
    expect(useSettingsStore.getState().settings.defaultPrintBedDepth).toBe(320);
    expect(useLayoutStore.getState().layout.printBedSize).toBe(350);
    expect(useLayoutStore.getState().layout.printBedDepth).toBe(320);
  });

  it('applies the hub bed to a layout opened later', () => {
    useLayoutStore.setState({ activeLayoutId: 'andere-schublade' as LayoutId });
    useLayoutStore.getState().setPrintBedSize(220, 220);
    useLayoutStore.setState({ activeLayoutId: 'dritte-schublade' as LayoutId });
    expect(useLayoutStore.getState().layout.printBedSize).toBe(350);
  });

  it('joins split baseplates with dovetails unless the layout chose otherwise', () => {
    useLayoutStore.setState((s) => ({ layout: { ...s.layout, baseplateParams: undefined } }));
    useLayoutStore.setState({ activeLayoutId: 'vierte-schublade' as LayoutId });
    expect(useLayoutStore.getState().layout.baseplateParams?.connectorNubs).toBe(true);
    expect(useLayoutStore.getState().layout.baseplateParams?.connectorStyle).toBeUndefined();

    const chosen = useLayoutStore.getState().layout.baseplateParams;
    if (!chosen) throw new Error('baseplate missing');
    useLayoutStore.getState().setBaseplateParams({ ...chosen, connectorNubs: false });
    useLayoutStore.setState({ activeLayoutId: 'fuenfte-schublade' as LayoutId });
    expect(useLayoutStore.getState().layout.baseplateParams?.connectorNubs).toBe(false);
  });

  it('ignores malformed beds', () => {
    window.dispatchEvent(new CustomEvent('pf:bed', { detail: { x: 'groß', y: 0 } }));
    expect(useLayoutStore.getState().layout.printBedSize).toBe(350);
  });
});
