import { describe, expect, it } from 'vitest';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import type { BinParams } from '@/features/bin-designer/types';
import { cutoutInterior } from '@/features/bin-designer/utils/binDimensions';
import { cutoutWallHeightMm } from '@/features/bin-designer/utils/cutoutFill';
import { FIT_FLOOR_MM, FIT_RIM_MM, fitBinToMesh } from './fitBinToMesh';

const params: BinParams = { ...DEFAULT_BIN_PARAMS, width: 3, depth: 3, height: 6 };

describe('fitBinToMesh', () => {
  it('picks the smallest footprint and height that hold the part', () => {
    const fit = fitBinToMesh(params, { x: 60, y: 20 }, 15, 0.4, false);
    expect(fit).not.toBeNull();
    if (!fit) return;
    const inner = cutoutInterior({ ...params, ...fit });
    expect(inner.innerW).toBeGreaterThanOrEqual(60 + 2 * (0.4 + FIT_RIM_MM));
    expect(inner.innerD).toBeGreaterThanOrEqual(20 + 2 * (0.4 + FIT_RIM_MM));
    expect(cutoutInterior({ ...params, width: fit.width - 1 }).innerW).toBeLessThan(
      60 + 2 * (0.4 + FIT_RIM_MM)
    );
    expect(cutoutWallHeightMm({ ...params, height: fit.height })).toBeGreaterThanOrEqual(
      15 + FIT_FLOOR_MM
    );
    expect(cutoutWallHeightMm({ ...params, height: fit.height - 1 })).toBeLessThan(
      15 + FIT_FLOOR_MM
    );
    expect([fit.width, fit.depth]).toEqual([2, 1]);
  });

  it('shrinks a bin that is larger than the part needs', () => {
    expect(
      fitBinToMesh({ ...params, width: 6, depth: 6, height: 12 }, { x: 10, y: 10 }, 3, 0.4, false)
    ).toEqual({
      width: 1,
      depth: 1,
      height: 2,
    });
  });

  it('uses half units in half-grid mode', () => {
    const fit = fitBinToMesh(params, { x: 50, y: 10 }, 3, 0.4, true);
    expect(fit?.width).toBe(1.5);
    expect(fit?.depth).toBe(0.5);
  });

  it('leaves room below a raised rim offset', () => {
    const plain = fitBinToMesh(params, { x: 10, y: 10 }, 20, 0.4, false);
    const offset = fitBinToMesh(
      { ...params, cutoutConfig: { ...params.cutoutConfig, topOffset: 14 } },
      { x: 10, y: 10 },
      20,
      0.4,
      false
    );
    expect((offset?.height ?? 0) - (plain?.height ?? 0)).toBe(2);
  });

  it('gives up past the largest bin', () => {
    expect(fitBinToMesh(params, { x: 900, y: 10 }, 3, 0.4, false)).toBeNull();
  });
});
