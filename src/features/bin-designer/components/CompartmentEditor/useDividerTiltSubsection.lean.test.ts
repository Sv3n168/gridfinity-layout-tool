import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDividerTiltSubsection } from './useDividerTiltSubsection';
import { useDesignerStore } from '@/features/bin-designer/store';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import { resetAllStores } from '@/test/testUtils';

describe('applying a lean to a whole axis', () => {
  beforeEach(() => {
    resetAllStores();
    useDesignerStore.setState({ params: DEFAULT_BIN_PARAMS });
    useDesignerStore.getState().setCompartmentGrid(3, 1);
  });

  it('keeps each divider’s own height', () => {
    const s = useDesignerStore.getState();
    s.setDividerHeights([{ a: 1, b: 2 }], 12);
    s.setDividerOverride(0, 1, 0, 0, 10);
    const { result } = renderHook(() => useDividerTiltSubsection());
    const leaning = result.current.rows.find((r) => r.compartmentA === 0 && r.compartmentB === 1);
    if (!leaning) throw new Error('expected the 0–1 divider');
    act(() => result.current.handlers.applyLeanToAxis(leaning));
    const overrides = useDesignerStore.getState().params.compartments.dividerOverrides ?? [];
    const other = overrides.find((o) => o.compartmentA === 1 && o.compartmentB === 2);
    expect(other?.heightMm).toBe(12);
    expect(other?.rakeDeg ?? 0).not.toBe(0);
  });
});
