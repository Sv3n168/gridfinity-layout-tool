import { describe, it, expect, beforeEach } from 'vitest';
import { useDesignerStore } from '@/features/bin-designer/store/designer';
import { validateDividerOverride } from '@/features/bin-designer/utils/compartments';

const overrides = () => useDesignerStore.getState().params.compartments.dividerOverrides;

describe('DesignerStore - per-divider heights', () => {
  beforeEach(() => {
    useDesignerStore.setState(useDesignerStore.getInitialState());
    useDesignerStore.getState().setCompartmentGrid(3, 1);
  });

  it('stores a height-only override and drops it again at the bin height', () => {
    const { setDividerHeights } = useDesignerStore.getState();
    setDividerHeights([{ a: 1, b: 0 }], 12);
    expect(overrides()).toEqual([
      { compartmentA: 0, compartmentB: 1, offsetStart: 0, offsetEnd: 0, heightMm: 12 },
    ]);
    setDividerHeights([{ a: 0, b: 1 }], undefined);
    expect(overrides()).toBeUndefined();
  });

  it('sets several dividers in one undo step', () => {
    useDesignerStore.getState().setDividerHeights(
      [
        { a: 0, b: 1 },
        { a: 1, b: 2 },
      ],
      15
    );
    expect(overrides()?.map((o) => o.heightMm)).toEqual([15, 15]);
    useDesignerStore.getState().undo();
    expect(overrides()).toBeUndefined();
  });

  it('keeps the height when the divider is tilted, straightened or all reset', () => {
    const s = useDesignerStore.getState();
    s.setDividerHeights([{ a: 0, b: 1 }], 10);
    s.setDividerOverride(0, 1, 3, -3);
    expect(overrides()?.[0]).toMatchObject({ offsetStart: 3, offsetEnd: -3, heightMm: 10 });
    s.removeDividerOverride(0, 1);
    expect(overrides()?.[0]).toMatchObject({ offsetStart: 0, offsetEnd: 0, heightMm: 10 });
    s.setDividerOverride(0, 1, 2, 2);
    s.clearDividerOverrides();
    expect(overrides()).toEqual([
      { compartmentA: 0, compartmentB: 1, offsetStart: 0, offsetEnd: 0, heightMm: 10 },
    ]);
  });

  it('keeps a height on its divider when a merge renumbers the compartments', () => {
    const s = useDesignerStore.getState();
    s.setCompartmentGrid(4, 1);
    s.setDividerHeights([{ a: 2, b: 3 }], 11);
    s.mergeCells([0, 1]);
    // Compartments 2 and 3 are now 1 and 2.
    expect(overrides()).toEqual([
      { compartmentA: 1, compartmentB: 2, offsetStart: 0, offsetEnd: 0, heightMm: 11 },
    ]);
  });

  it('validates the height', () => {
    const config = useDesignerStore.getState().params.compartments;
    const base = { compartmentA: 0, compartmentB: 1, offsetStart: 0, offsetEnd: 0 };
    expect(validateDividerOverride(config, { ...base, heightMm: 8 })).toBeNull();
    expect(validateDividerOverride(config, { ...base, heightMm: -2 })).toBe('height-out-of-bounds');
    expect(validateDividerOverride(config, { ...base, heightMm: Number.NaN })).toBe(
      'height-out-of-bounds'
    );
  });
});
