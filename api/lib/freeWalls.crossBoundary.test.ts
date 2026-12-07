/**
 * The free-wall bounds are hand-copied into the server validator. Whatever the
 * editor hands the store, the store's normalisation must yield walls the
 * server accepts, or sync and shares 400 on a wall dragged past a limit.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { validateFreeWalls } from './designerCompartmentValidation.js';
import { useDesignerStore } from '@/features/bin-designer/store/designer';
import { FREE_WALL_LIMITS, migrateFreeWalls } from '@/features/bin-designer/utils/freeWalls';
import type { FreeWall } from '@/features/bin-designer/types';

const wall = (over: Partial<FreeWall>): FreeWall => ({
  id: 'fw1',
  x0: 10,
  y0: 10,
  x1: 50,
  y1: 10,
  heightMm: 20,
  thicknessMm: 1.2,
  ...over,
});

describe('free walls: client normalisation passes the server', () => {
  beforeEach(() => {
    useDesignerStore.setState(useDesignerStore.getInitialState());
  });

  it('the limits match', () => {
    expect(
      validateFreeWalls([
        wall({
          x0: FREE_WALL_LIMITS.maxCoordMm,
          heightMm: FREE_WALL_LIMITS.maxHeightMm,
          thicknessMm: FREE_WALL_LIMITS.maxThicknessMm,
        }),
      ])
    ).toBeNull();
    expect(
      validateFreeWalls([
        wall({
          heightMm: FREE_WALL_LIMITS.minHeightMm,
          thicknessMm: FREE_WALL_LIMITS.minThicknessMm,
        }),
      ])
    ).toBeNull();
    expect(validateFreeWalls([wall({ x0: FREE_WALL_LIMITS.maxCoordMm + 0.01 })])).not.toBeNull();
    expect(
      validateFreeWalls([wall({ heightMm: FREE_WALL_LIMITS.minHeightMm - 0.01 })])
    ).not.toBeNull();
    expect(
      validateFreeWalls(
        Array.from({ length: FREE_WALL_LIMITS.maxCount }, (_, i) => wall({ id: `fw${String(i)}` }))
      )
    ).toBeNull();
    expect(
      validateFreeWalls(
        Array.from({ length: FREE_WALL_LIMITS.maxCount + 1 }, (_, i) =>
          wall({ id: `fw${String(i)}` })
        )
      )
    ).not.toBeNull();
  });

  it('every out-of-range edit is stored in a form the server accepts', () => {
    const edits: FreeWall[][] = [
      [wall({ x0: -5, y1: 2000 })],
      [wall({ heightMm: 0.5, thicknessMm: 0.1 })],
      [wall({ heightMm: 9999, thicknessMm: 40 })],
      [wall({ x0: 1.23456, y0: 7.891011 })],
      [wall({ id: 'a' }), wall({ id: 'a' })],
      [wall({ id: '' })],
      Array.from({ length: 40 }, (_, i) => wall({ id: `w${String(i)}` })),
    ];
    for (const walls of edits) {
      useDesignerStore.getState().setFreeWalls(walls);
      const stored = useDesignerStore.getState().params.freeWalls;
      expect(validateFreeWalls(stored), JSON.stringify(walls[0])).toBeNull();
      expect(stored).toEqual(migrateFreeWalls(walls));
    }
  });

  it('an empty list clears the field, and a no-op edit pushes no undo step', () => {
    const s = useDesignerStore.getState();
    s.setFreeWalls([wall({})]);
    const before = useDesignerStore.getState().history.past.length;
    s.setFreeWalls([wall({})]);
    expect(useDesignerStore.getState().history.past.length).toBe(before);
    s.setFreeWalls([]);
    expect(useDesignerStore.getState().params.freeWalls).toBeUndefined();
  });
});
