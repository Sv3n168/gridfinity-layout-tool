import { describe, it, expect } from 'vitest';
import {
  defaultFreeWall,
  freeWallAngleDeg,
  freeWallLength,
  migrateFreeWalls,
  snapFreeWallPoint,
  withLengthAndAngle,
} from './freeWalls';

describe('free walls', () => {
  it('drops malformed walls, clamps numbers and renames duplicate ids', () => {
    const out = migrateFreeWalls([
      { id: 'a', x0: -5, y0: 0, x1: 20, y1: 2000, heightMm: 1, thicknessMm: 50 },
      { id: 'a', x0: 1, y0: 1, x1: 2, y1: 2, heightMm: 10, thicknessMm: 1 },
      { id: 'b', x0: 'x', y0: 0, x1: 1, y1: 1, heightMm: 10, thicknessMm: 1 },
      null,
    ]);
    expect(out).toEqual([
      { id: 'a', x0: 0, y0: 0, x1: 20, y1: 1000, heightMm: 2, thicknessMm: 10 },
      { id: 'fw1', x0: 1, y0: 1, x1: 2, y1: 2, heightMm: 10, thicknessMm: 1 },
    ]);
    expect(migrateFreeWalls([])).toBeUndefined();
    expect(migrateFreeWalls('nope')).toBeUndefined();
  });

  it('starts a new wall across the middle of the longer side', () => {
    const w = defaultFreeWall([], 80, 40, 30, 1.2);
    expect(w).toMatchObject({ x0: 40, y0: 0, x1: 40, y1: 40, heightMm: 30, thicknessMm: 1.2 });
    expect(defaultFreeWall([w], 80, 40, 30, 1.2).id).not.toBe(w.id);
  });

  it('re-aims a wall by length and angle from its start', () => {
    const w = withLengthAndAngle(defaultFreeWall([], 80, 40, 30, 1.2), 25, 0);
    expect(freeWallLength(w)).toBeCloseTo(25);
    expect(freeWallAngleDeg(w)).toBeCloseTo(0);
    expect(w.x0).toBe(40);
  });

  it('snaps to the walls, the centre and other ends, else to whole millimetres', () => {
    const other = { id: 'o', x0: 13, y0: 7, x1: 13, y1: 30, heightMm: 10, thicknessMm: 1 };
    expect(snapFreeWallPoint(1.5, 39, 80, 40, [], 2)).toEqual({ x: 0, y: 40 });
    expect(snapFreeWallPoint(39.2, 21.4, 80, 40, [], 2)).toEqual({ x: 40, y: 20 });
    expect(snapFreeWallPoint(12.2, 6.2, 80, 40, [other], 2)).toEqual({ x: 13, y: 7 });
    expect(snapFreeWallPoint(30.4, 10.6, 80, 40, [], 0.1)).toEqual({ x: 30, y: 11 });
    expect(snapFreeWallPoint(-4, 50, 80, 40, [], 2)).toEqual({ x: 0, y: 40 });
  });
});
