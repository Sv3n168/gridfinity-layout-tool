// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { initBrepjs, getGenerateBin } from './__kernel-tests__/wasmInit';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import type { BinParams, FreeWall } from '@/features/bin-designer/types';
import type { MeshData } from '../../bridge/meshData';
import { binDimensions } from '@/features/bin-designer/utils/binDimensions';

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

function bounds(m: MeshData): { minX: number; maxX: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < m.vertices.length; i += 3) {
    minX = Math.min(minX, m.vertices[i]);
    maxX = Math.max(maxX, m.vertices[i]);
  }
  return { minX, maxX };
}

const base = (freeWalls?: FreeWall[], width = 2): BinParams => ({
  ...DEFAULT_BIN_PARAMS,
  width,
  depth: 1,
  height: 6,
  ...(freeWalls ? { freeWalls } : {}),
});

const wall = (over: Partial<FreeWall> = {}): FreeWall => ({
  id: 'fw1',
  x0: 20,
  y0: 5,
  x1: 20,
  y1: 25,
  heightMm: 15,
  thicknessMm: 2,
  ...over,
});

beforeAll(async () => {
  await initBrepjs();
}, 120_000);

describe('free walls', () => {
  it('add exactly the wall that was drawn', () => {
    const generate = getGenerateBin();
    const plain = generate(base(), undefined, false);
    const walled = generate(base([wall()]), undefined, false);
    expect(walled.triangleCount).toBeGreaterThan(plain.triangleCount);
    expect(Array.from(walled.vertices).every(Number.isFinite)).toBe(true);
    const added = volume(walled) - volume(plain);
    // 20 mm long × 2 mm thick × 15 mm high, standing on the floor.
    expect(added / (20 * 2 * 15)).toBeGreaterThan(0.97);
    expect(added / (20 * 2 * 15)).toBeLessThan(1.03);
    expect(bounds(walled)).toEqual(bounds(plain));
  });

  it('cap at the interior height and clip to the interior', () => {
    const generate = getGenerateBin();
    const plain = volume(generate(base(), undefined, false));
    const tall = volume(generate(base([wall({ heightMm: 400 })]), undefined, false));
    const capped = volume(generate(base([wall({ heightMm: 300 })]), undefined, false));
    expect(Math.abs(tall - capped)).toBeLessThan(1);
    const overshoot = generate(
      base([wall({ x0: -50, y0: 10, x1: 900, y1: 10 })]),
      undefined,
      false
    );
    expect(bounds(overshoot)).toEqual(bounds(generate(base(), undefined, false)));
    expect(volume(overshoot)).toBeGreaterThan(plain);
  });

  it('builds a diagonal wall at a half-grid width', () => {
    const params = base([wall({ x0: 0, y0: 0, x1: 60, y1: 35 })], 1.5);
    const { innerW } = binDimensions(params);
    expect(innerW).toBeGreaterThan(55);
    const m = getGenerateBin()(params, undefined, false);
    expect(m.triangleCount).toBeGreaterThan(0);
    expect(volume(m)).toBeGreaterThan(
      volume(getGenerateBin()(base(undefined, 1.5), undefined, false))
    );
  });
});
