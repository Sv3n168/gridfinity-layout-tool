import { beforeEach, describe, expect, it } from 'vitest';
import { STAGING_ID } from '@/core/constants';
import { gridUnits, heightUnits, mm } from '@/core/types';
import { createTestBin, createTestLayout, resetAllStores } from '@/test/testUtils';
import { saveDefaultParams } from '../storage/defaultParamsStorage';
import { DEFAULT_BIN_PARAMS } from '../constants/defaults';
import { paramsForBin } from './paramsForBin';

describe('paramsForBin', () => {
  beforeEach(() => {
    resetAllStores();
    localStorage.clear();
  });

  it('takes the size from the bin and the units from the layout', () => {
    const layout = {
      ...createTestLayout(),
      gridUnitMm: mm(50),
      gridUnitMmY: mm(40),
      heightUnitMm: mm(8),
    };
    const bin = createTestBin({
      width: gridUnits(2),
      depth: gridUnits(3),
      height: heightUnits(5),
    });
    expect(paramsForBin(bin, layout)).toMatchObject({
      width: 2,
      depth: 3,
      height: 5,
      gridUnitMm: 50,
      gridUnitMmY: 40,
      heightUnitMm: 8,
    });
  });

  it('starts from the saved default for new bins', () => {
    saveDefaultParams({ ...DEFAULT_BIN_PARAMS, wallThickness: 2 });
    expect(paramsForBin(createTestBin(), createTestLayout()).wallThickness).toBe(2);
  });

  it('puts the half cell where the layout draws it', () => {
    const layout = createTestLayout();
    const half = { width: gridUnits(1.5), depth: gridUnits(1) };
    const at = (x: number) => paramsForBin(createTestBin({ ...half, x: gridUnits(x) }), layout);
    expect(at(0).fractionalEdgeX).toBe('end');
    expect(at(0.5).fractionalEdgeX).toBe('start');
  });

  it('keeps the default edge for a stashed bin', () => {
    const bin = createTestBin({
      width: gridUnits(1.5),
      x: gridUnits(0.5),
      layerId: STAGING_ID,
    });
    expect(paramsForBin(bin, createTestLayout()).fractionalEdgeX).toBe(
      DEFAULT_BIN_PARAMS.fractionalEdgeX
    );
  });
});
