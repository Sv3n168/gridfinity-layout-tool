/**
 * Smallest bin that holds an imported part as a pocket, for the import
 * dialog's "fit the bin to the part" option.
 *
 * Searched rather than solved, like `computeGrowToFit`: each candidate is
 * measured through the real `cutoutInterior` and wall height, so walls,
 * tolerance, overhang, pull tabs and the base style stay in step with the
 * generator.
 */

import { DESIGNER_CONSTRAINTS, minHeightUnits } from '@/features/bin-designer/constants';
import type { BinParams } from '@/features/bin-designer/types';
import { cutoutInterior } from '@/features/bin-designer/utils/binDimensions';
import { cutoutWallHeightMm, heldCutoutFillMm } from '@/features/bin-designer/utils/cutoutFill';
import { isPartialMask } from '@/shared/utils/cellMask';

/** Solid rim kept between the pocket and the interior wall, per side. */
export const FIT_RIM_MM = 2;
/** Fill kept under the deepest point of the pocket. */
export const FIT_FLOOR_MM = 1;

export interface MeshFitTarget {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

function smallest(
  from: number,
  to: number,
  step: number,
  ok: (n: number) => boolean
): number | null {
  for (let n = from; n <= to + 1e-9; n += step) if (ok(n)) return n;
  return null;
}

/**
 * Null when the bin has a custom footprint (its mask decides the usable area)
 * or the part needs more than the designer allows.
 */
export function fitBinToMesh(
  params: BinParams,
  part: { readonly x: number; readonly y: number },
  cutDepthMm: number,
  clearanceMm: number,
  halfGridMode: boolean
): MeshFitTarget | null {
  if (isPartialMask(params.cellMask)) return null;
  const step = halfGridMode ? 0.5 : 1;
  const needW = part.x + 2 * (clearanceMm + FIT_RIM_MM);
  const needD = part.y + 2 * (clearanceMm + FIT_RIM_MM);
  const width = smallest(
    step,
    DESIGNER_CONSTRAINTS.MAX_DIMENSION,
    step,
    (w) => cutoutInterior({ ...params, width: w }).innerW >= needW
  );
  const depth = smallest(
    step,
    DESIGNER_CONSTRAINTS.MAX_DIMENSION,
    step,
    (d) => cutoutInterior({ ...params, depth: d }).innerD >= needD
  );
  if (width === null || depth === null) return null;

  const needFill = cutDepthMm + FIT_FLOOR_MM;
  // A floor-anchored fill keeps its height when the bin resizes, so only the
  // wall has to reach it; against the rim the fill follows the wall down.
  const held = heldCutoutFillMm(params);
  const height = smallest(
    minHeightUnits(params.base, params.heightUnitMm),
    DESIGNER_CONSTRAINTS.MAX_HEIGHT,
    1,
    (h) => {
      const wall = cutoutWallHeightMm({ ...params, height: h });
      const fill = held === null ? wall - params.cutoutConfig.topOffset : wall;
      return fill >= needFill;
    }
  );
  if (height === null) return null;
  return { width, depth, height };
}
