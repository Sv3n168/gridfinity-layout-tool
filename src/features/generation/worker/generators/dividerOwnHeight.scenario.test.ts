// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { labelTabInteriorDims } from '@/shared/utils/labelTabPlan';
import { initBrepjs, getGenerateBin } from './__kernel-tests__/wasmInit';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import type { BinParams, DividerOverride } from '@/features/bin-designer/types';
import type { MeshData } from '../../bridge/meshData';

function volume(m: MeshData): number {
  const v = m.vertices;
  const t = m.indices;
  let vol = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3;
    const b = t[i + 1] * 3;
    const c = t[i + 2] * 3;
    vol +=
      (v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) -
        v[a + 1] * (v[b] * v[c + 2] - v[b + 2] * v[c]) +
        v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c])) /
      6;
  }
  return Math.abs(vol);
}

const THICKNESS = 1.2;

function params(overrides?: DividerOverride[], width = 2): BinParams {
  return {
    ...DEFAULT_BIN_PARAMS,
    width,
    depth: 1,
    height: 6,
    compartments: {
      cols: 3,
      rows: 1,
      cells: [0, 1, 2],
      thickness: THICKNESS,
      ...(overrides ? { dividerOverrides: overrides } : {}),
    },
  };
}

const own = (a: number, b: number, heightMm: number): DividerOverride => ({
  compartmentA: a,
  compartmentB: b,
  offsetStart: 0,
  offsetEnd: 0,
  heightMm,
});

beforeAll(async () => {
  await initBrepjs();
}, 120_000);

describe('a divider with its own height', () => {
  it('takes away the material above it, and only on that divider', () => {
    const generate = getGenerateBin();
    const full = generate(params(), undefined, false);
    const oneLow = generate(params([own(0, 1, 10)]), undefined, false);
    const bothLow = generate(params([own(0, 1, 10), own(1, 2, 10)]), undefined, false);

    for (const m of [full, oneLow, bothLow]) {
      expect(m.triangleCount).toBeGreaterThan(0);
      expect(Array.from(m.vertices).every(Number.isFinite)).toBe(true);
    }
    const vFull = volume(full);
    const vOne = volume(oneLow);
    const vBoth = volume(bothLow);
    expect(vOne).toBeLessThan(vFull);
    expect(vBoth).toBeLessThan(vOne);

    // Each shortened wall loses thickness × depth × the height cut off. The
    // second divider removes the same as the first.
    const firstLoss = vFull - vOne;
    const secondLoss = vOne - vBoth;
    expect(secondLoss / firstLoss).toBeGreaterThan(0.9);
    expect(secondLoss / firstLoss).toBeLessThan(1.1);
    const dims = labelTabInteriorDims(params());
    if (!dims) throw new Error('expected interior dims');
    // Overrides share the divider prism's frame, so the height cut off is the full prism minus 10.
    // The fillets where the divider meets the walls shorten with it, adding a few percent.
    const expected = THICKNESS * dims.innerD * (dims.interiorHeight - 10);
    expect(firstLoss / expected).toBeGreaterThan(0.99);
    expect(firstLoss / expected).toBeLessThan(1.07);
  });

  it('builds at half-grid widths', () => {
    const m = getGenerateBin()(params([own(0, 1, 8)], 1.5), undefined, false);
    expect(m.triangleCount).toBeGreaterThan(0);
    expect(volume(m)).toBeGreaterThan(0);
  });

  it('a height at or above the bin height changes nothing', () => {
    const generate = getGenerateBin();
    const vFull = volume(generate(params(), undefined, false));
    const vHigh = volume(generate(params([own(0, 1, 400)]), undefined, false));
    expect(Math.abs(vHigh - vFull) / vFull).toBeLessThan(0.002);
  });
});
