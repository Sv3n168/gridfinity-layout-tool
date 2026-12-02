/** Fixed walls drawn anywhere in the interior, on top of the compartment grid. */

import { clone, fuseAll, unwrap, withScope } from 'brepjs';
import type { DisposalScope, Shape3D, ValidSolid } from 'brepjs';
import type { BinParams, FreeWall } from '@/shared/types/bin';
import { isPartialMask } from '@/shared/utils/cellMask';
import { resolveBinFloorMm } from '@/shared/utils/slotMath';
import { buildTiltedWallSegment } from './compartmentDividerSegments';
import { buildCacheKey, compactKey, quantize, stableSerialize } from './cacheKeyUtils';
import { FeatureTag } from './featureTags';
import type { FeatureBuilder } from './pipeline/featureBuilder';

/** A free wall in bin-centred coordinates, ready for the prism builder. */
export interface FreeWallPlan {
  readonly startX: number;
  readonly startY: number;
  readonly endX: number;
  readonly endY: number;
  readonly thickness: number;
  readonly height: number;
}

const MIN_LENGTH_MM = 1;
const MIN_HEIGHT_MM = 2;
const MIN_THICKNESS_MM = 0.4;

/**
 * Resolve the stored walls to bin-centred plans. Walls too short, too thin or
 * outside the interior are dropped rather than failing the bin: a wall the user
 * is still dragging into place must not take the whole preview down.
 */
export function planFreeWalls(
  walls: readonly FreeWall[] | undefined,
  innerW: number,
  innerD: number,
  interiorHeight: number,
  floorZ: number
): FreeWallPlan[] {
  if (!walls || walls.length === 0 || innerW <= 0 || innerD <= 0) return [];
  const out: FreeWallPlan[] = [];
  for (const w of walls) {
    const coords = [w.x0, w.y0, w.x1, w.y1, w.heightMm, w.thicknessMm];
    if (!coords.every(Number.isFinite)) continue;
    const x0 = clamp(w.x0, 0, innerW);
    const x1 = clamp(w.x1, 0, innerW);
    const y0 = clamp(w.y0, 0, innerD);
    const y1 = clamp(w.y1, 0, innerD);
    if (Math.hypot(x1 - x0, y1 - y0) < MIN_LENGTH_MM) continue;
    // The prism starts under the floor slab, like the grid dividers, so the
    // stored height above the cavity floor is lifted by the floor.
    const height = Math.min(interiorHeight, floorZ + w.heightMm);
    if (height - floorZ < MIN_HEIGHT_MM || w.thicknessMm < MIN_THICKNESS_MM) continue;
    out.push({
      startX: x0 - innerW / 2,
      startY: y0 - innerD / 2,
      endX: x1 - innerW / 2,
      endY: y1 - innerD / 2,
      thickness: w.thicknessMm,
      height,
    });
  }
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function buildFreeWalls(
  params: BinParams,
  innerW: number,
  innerD: number,
  interiorHeight: number
): Shape3D | null {
  const plans = planFreeWalls(
    params.freeWalls,
    innerW,
    innerD,
    interiorHeight,
    resolveBinFloorMm(params)
  );
  if (plans.length === 0) return null;
  return withScope((scope: DisposalScope): Shape3D | null => {
    const solids: Shape3D[] = [];
    for (const p of plans) {
      const wall = buildTiltedWallSegment(scope, {
        ...p,
        driftX: 0,
        driftY: 0,
        binInnerW: innerW,
        binInnerD: innerD,
      });
      if (wall) solids.push(wall);
    }
    if (solids.length === 0) return null;
    const fused =
      solids.length === 1 ? solids[0] : scope.register(unwrap(fuseAll(solids as ValidSolid[])));
    return unwrap(clone(fused));
  });
}

export const freeWallsFeature: FeatureBuilder = {
  name: 'freeWalls',
  tag: FeatureTag.DIVIDER,
  target: 'fuse',
  // A custom footprint's interior is not the rectangle the walls are clipped to.
  shouldBuild: (ctx) =>
    (ctx.params.freeWalls?.length ?? 0) > 0 &&
    !ctx.dimensions.isSlotted &&
    !isPartialMask(ctx.params.cellMask),
  cacheKey: (ctx) => {
    const { dimensions: dim, params } = ctx;
    return compactKey(
      buildCacheKey(
        'v1',
        dim.shellKey,
        quantize(dim.innerW),
        quantize(dim.innerD),
        quantize(dim.interiorHeight),
        quantize(resolveBinFloorMm(params)),
        stableSerialize(params.freeWalls ?? [])
      )
    );
  },
  build: (ctx) => {
    const { params, dimensions: dim } = ctx;
    const result = buildFreeWalls(params, dim.innerW, dim.innerD, dim.interiorHeight);
    return result ? [result] : null;
  },
};
