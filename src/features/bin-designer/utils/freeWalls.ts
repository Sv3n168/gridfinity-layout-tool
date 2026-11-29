import type { FreeWall } from '../types';

/** Mirrored in `api/lib/designerCompartmentValidation.ts` (`validateFreeWalls`). */
export const FREE_WALL_LIMITS = {
  maxCount: 32,
  maxCoordMm: 1000,
  minHeightMm: 2,
  maxHeightMm: 500,
  minThicknessMm: 0.4,
  maxThicknessMm: 10,
} as const;

const round = (v: number): number => Math.round(v * 100) / 100;

/**
 * Normalise stored free walls on load: anything malformed is dropped, numbers
 * are clamped to the limits, and an empty list becomes `undefined` so designs
 * without free walls keep their old fingerprint.
 */
export function migrateFreeWalls(raw: unknown): FreeWall[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: FreeWall[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, FREE_WALL_LIMITS.maxCount)) {
    if (typeof item !== 'object' || item === null) continue;
    const w = item as Record<string, unknown>;
    const nums = [w.x0, w.y0, w.x1, w.y1, w.heightMm, w.thicknessMm];
    if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) continue;
    const id =
      typeof w.id === 'string' && w.id !== '' && !seen.has(w.id) ? w.id : newFreeWallId(seen);
    seen.add(id);
    const coord = (n: unknown): number =>
      round(Math.min(FREE_WALL_LIMITS.maxCoordMm, Math.max(0, n as number)));
    out.push({
      id,
      x0: coord(w.x0),
      y0: coord(w.y0),
      x1: coord(w.x1),
      y1: coord(w.y1),
      heightMm: round(
        Math.min(
          FREE_WALL_LIMITS.maxHeightMm,
          Math.max(FREE_WALL_LIMITS.minHeightMm, w.heightMm as number)
        )
      ),
      thicknessMm: round(
        Math.min(
          FREE_WALL_LIMITS.maxThicknessMm,
          Math.max(FREE_WALL_LIMITS.minThicknessMm, w.thicknessMm as number)
        )
      ),
    });
  }
  return out.length > 0 ? out : undefined;
}

export function newFreeWallId(taken: ReadonlySet<string> = new Set()): string {
  for (let i = 1; ; i++) {
    const id = `fw${String(i)}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * A new wall across the middle of the interior, along the longer side so it
 * splits the bin into two usable halves.
 */
export function defaultFreeWall(
  existing: readonly FreeWall[],
  innerW: number,
  innerD: number,
  heightMm: number,
  thicknessMm: number
): FreeWall {
  const id = newFreeWallId(new Set(existing.map((w) => w.id)));
  const alongX = innerW >= innerD;
  return {
    id,
    x0: alongX ? round(innerW / 2) : 0,
    y0: alongX ? 0 : round(innerD / 2),
    x1: alongX ? round(innerW / 2) : round(innerW),
    y1: alongX ? round(innerD) : round(innerD / 2),
    heightMm: round(heightMm),
    thicknessMm: round(thicknessMm),
  };
}

export function freeWallLength(w: Pick<FreeWall, 'x0' | 'y0' | 'x1' | 'y1'>): number {
  return Math.hypot(w.x1 - w.x0, w.y1 - w.y0);
}

/** Angle in degrees from the +X axis (counter-clockwise, Y toward the back). */
export function freeWallAngleDeg(w: Pick<FreeWall, 'x0' | 'y0' | 'x1' | 'y1'>): number {
  return (Math.atan2(w.y1 - w.y0, w.x1 - w.x0) * 180) / Math.PI;
}

/** Re-aim a wall from its start point, keeping the start where it is. */
export function withLengthAndAngle(w: FreeWall, lengthMm: number, angleDeg: number): FreeWall {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    ...w,
    x1: round(w.x0 + Math.cos(rad) * lengthMm),
    y1: round(w.y0 + Math.sin(rad) * lengthMm),
  };
}

/**
 * Snap a point to the interior walls, the centre lines, the end points of
 * other walls and a millimetre grid, in that order of preference.
 */
export function snapFreeWallPoint(
  x: number,
  y: number,
  innerW: number,
  innerD: number,
  others: readonly FreeWall[],
  toleranceMm: number,
  gridMm = 1
): { x: number; y: number } {
  const xs = [0, innerW, innerW / 2, ...others.flatMap((w) => [w.x0, w.x1])];
  const ys = [0, innerD, innerD / 2, ...others.flatMap((w) => [w.y0, w.y1])];
  const pick = (v: number, targets: readonly number[]): number => {
    let best: number | null = null;
    for (const t of targets) {
      if (Math.abs(t - v) <= toleranceMm && (best === null || Math.abs(t - v) < Math.abs(best - v)))
        best = t;
    }
    return best ?? Math.round(v / gridMm) * gridMm;
  };
  return {
    x: round(Math.min(innerW, Math.max(0, pick(x, xs)))),
    y: round(Math.min(innerD, Math.max(0, pick(y, ys)))),
  };
}

const reachesOut = (w: FreeWall, innerW: number, innerD: number): boolean =>
  Math.max(w.x0, w.x1) > innerW + 0.01 || Math.max(w.y0, w.y1) > innerD + 0.01;

/** Walls a smaller bin left reaching past its interior; the build cuts them short there. */
export function wallsOutside(walls: readonly FreeWall[], innerW: number, innerD: number): number {
  return walls.filter((w) => reachesOut(w, innerW, innerD)).length;
}

/** Ends pulled back into the interior; a wall wholly outside, or with no length left, is dropped. */
export function fitWallsInside(
  walls: readonly FreeWall[],
  innerW: number,
  innerD: number
): FreeWall[] {
  const out: FreeWall[] = [];
  for (const w of walls) {
    if (!reachesOut(w, innerW, innerD)) {
      out.push(w);
      continue;
    }
    // Wholly past the interior it would only end up lying along the outer wall.
    if (Math.min(w.x0, w.x1) >= innerW || Math.min(w.y0, w.y1) >= innerD) continue;
    const fit = {
      ...w,
      x0: round(Math.min(w.x0, innerW)),
      x1: round(Math.min(w.x1, innerW)),
      y0: round(Math.min(w.y0, innerD)),
      y1: round(Math.min(w.y1, innerD)),
    };
    if (Math.hypot(fit.x1 - fit.x0, fit.y1 - fit.y0) >= 1) out.push(fit);
  }
  return out;
}
