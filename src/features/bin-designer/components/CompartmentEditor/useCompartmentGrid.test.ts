import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useCompartmentGrid } from './useCompartmentGrid';
import { useDesignerStore } from '@/features/bin-designer/store';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import { useToastStore } from '@/core/store/toast';
import { resetAllStores } from '@/test/testUtils';

const messages = (): string[] => useToastStore.getState().toasts.map((x) => x.message);

describe('useCompartmentGrid', () => {
  beforeEach(() => {
    resetAllStores();
    useDesignerStore.setState(() => ({
      params: {
        ...DEFAULT_BIN_PARAMS,
        width: 2,
        depth: 2,
        compartments: {
          ...DEFAULT_BIN_PARAMS.compartments,
          cols: 2,
          rows: 1,
          cells: [0, 1],
          dividerOverrides: [
            { compartmentA: 0, compartmentB: 1, offsetStart: 0, offsetEnd: 0, heightMm: 12 },
          ],
        },
      },
    }));
  });

  it('says so when a new grid resets the divider heights and offsets', () => {
    const { result } = renderHook(() => useCompartmentGrid());
    act(() => result.current.applyGrid(3, 1));
    expect(useDesignerStore.getState().params.compartments.dividerOverrides).toBeUndefined();
    expect(messages()).toContain('Divider heights, offsets and leans were reset for the new grid');
  });

  it('stays quiet when there was nothing to reset', () => {
    useDesignerStore.setState((s) => ({
      params: {
        ...s.params,
        compartments: { ...s.params.compartments, dividerOverrides: undefined },
      },
    }));
    const { result } = renderHook(() => useCompartmentGrid());
    act(() => result.current.applyGrid(3, 1));
    expect(messages()).not.toContain(
      'Divider heights, offsets and leans were reset for the new grid'
    );
  });
});
