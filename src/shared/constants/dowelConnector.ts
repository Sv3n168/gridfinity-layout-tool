/**
 * Dowel connector for split baseplates (`connectorStyle: 'dowel'`): a blind
 * horizontal hole on both sides of every seam junction, along the rib that runs
 * between two cells, and a loose pin that spans the seam. The pin is printed,
 * or is a cut piece of 1.75 mm filament.
 *
 * The rib is all the material there is on a plate without a floor, so size and
 * height are derived from its cross-section rather than chosen by the user:
 * the largest pin that leaves {@link DOWEL_WALL_MM} of rib around its hole.
 * Shared by the worker (cutters, pin part), the UI (whether the style fits),
 * the print guide and the junction count, so they cannot disagree.
 */

import {
  baseplateFloorDepth,
  type BaseplateHeightParams,
} from '@/shared/printSettings/baseplateHeight';
import { GRIDFINITY_SPEC, plateProfileHeightMm } from '@/shared/printSettings/gridfinityGeometry';

export const DOWEL_SHAPES = ['hexagon', 'circle', 'square', 'triangle', 'filament'] as const;
export type DowelShape = (typeof DOWEL_SHAPES)[number];

export function isDowelShape(v: unknown): v is DowelShape {
  return typeof v === 'string' && (DOWEL_SHAPES as readonly string[]).includes(v);
}

/** Rib material kept around the hole, sideways and above (mm). */
export const DOWEL_WALL_MM = 0.8;
/** Material kept under the hole, so its floor prints as a closed layer (mm). */
export const DOWEL_FLOOR_MM = 0.6;
/** Per-side clearance of the hole around the pin, before the fit offset (mm). */
export const DOWEL_CLEARANCE = 0.15;
/** How far each hole reaches into its piece from the seam (mm). */
export const DOWEL_DEPTH_MM = 8;
/** Play at each end of the pin, so it never bottoms out before the seam closes (mm). */
export const DOWEL_END_PLAY_MM = 0.5;
/** Largest printed pin; beyond it the hole reaches the magnet pockets (mm). */
export const DOWEL_MAX_SIZE_MM = 5;
/** Smallest printed pin worth printing; below it a filament pin is stronger (mm). */
export const DOWEL_MIN_PRINTED_MM = 2.4;
export const FILAMENT_PIN_MM = 1.75;

const SIDES: Record<Exclude<DowelShape, 'filament'>, number> = {
  hexagon: 6,
  circle: 32,
  square: 4,
  triangle: 3,
};

/**
 * Outline of the pin's cross-section, centred on the origin, `x` along the seam
 * and `y` up. `size` is the width across flats (a circle's diameter, a
 * triangle's height). Flats are horizontal, so the pin prints lying on one and
 * the hole's roof is a short bridge.
 */
export function dowelOutline(shape: DowelShape, size: number): Array<[number, number]> {
  if (shape === 'triangle') {
    const h = size;
    const half = h / Math.sqrt(3);
    // Centred on its bounding box so the fit and the cutter share one centre.
    return [
      [-half, -h / 2],
      [half, -h / 2],
      [0, h / 2],
    ];
  }
  const n = shape === 'filament' ? SIDES.circle : SIDES[shape];
  const r = shape === 'hexagon' || shape === 'square' ? size / 2 / Math.cos(Math.PI / n) : size / 2;
  // Corners left and right on a hexagon, so its flats lie top and bottom.
  const start = shape === 'hexagon' ? 0 : Math.PI / n;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = start + (i * 2 * Math.PI) / n;
    out.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return out;
}

/** Half-width of the rib at height `z` above the plate bottom (mm). */
export function ribHalfWidthMm(
  z: number,
  floorDepthMm: number,
  lowProfile: boolean | undefined
): number {
  if (z < 0) return 0;
  if (z < floorDepthMm) return Infinity;
  const zz = z - floorDepthMm;
  const H = plateProfileHeightMm(lowProfile);
  const small = GRIDFINITY_SPEC.BASEPLATE_SMALL_TAPER;
  const big = GRIDFINITY_SPEC.BASEPLATE_BIG_TAPER;
  const base = small + big;
  if (zz > H) return 0;
  if (zz < small) return base - zz;
  const verticalTop = H - big;
  if (zz <= verticalTop) return big;
  return big - (zz - verticalTop);
}

export interface DowelFit {
  readonly viable: boolean;
  /** The shape actually used: `undefined` in the params resolves here. */
  readonly shape: DowelShape;
  /** Pin size across flats (mm). */
  readonly sizeMm: number;
  /** Hole size across flats, pin plus clearance on both sides (mm). */
  readonly holeSizeMm: number;
  /** Hole centre above the plate bottom (mm). */
  readonly centerZMm: number;
  readonly depthMm: number;
  /** Length of one pin (mm). */
  readonly pinLengthMm: number;
}

function holeFits(
  shape: DowelShape,
  holeSize: number,
  cz: number,
  floorDepthMm: number,
  low: boolean | undefined,
  totalHeight: number
): boolean {
  const pts = dowelOutline(shape, holeSize);
  // Densify the edges: a straight edge can cross the rib's chamfer between corners.
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    for (let t = 0; t < 1; t += 0.125) {
      const x = a[0] + (b[0] - a[0]) * t;
      const z = cz + a[1] + (b[1] - a[1]) * t;
      if (z < DOWEL_FLOOR_MM || z > totalHeight - DOWEL_WALL_MM) return false;
      if (Math.abs(x) + DOWEL_WALL_MM > ribHalfWidthMm(z, floorDepthMm, low) + 1e-9) return false;
    }
  }
  return true;
}

/** The lowest centre at which a hole of this size fits the rib, or null. */
function placeHole(
  shape: DowelShape,
  holeSize: number,
  floorDepthMm: number,
  low: boolean | undefined,
  totalHeight: number
): number | null {
  const pts = dowelOutline(shape, holeSize);
  const bottom = Math.min(...pts.map((p) => p[1]));
  for (let cz = DOWEL_FLOOR_MM - bottom; cz < totalHeight; cz += 0.05) {
    if (holeFits(shape, holeSize, cz, floorDepthMm, low, totalHeight))
      return Math.round(cz * 100) / 100;
  }
  return null;
}

/**
 * The dowel for a plate. `requested` undefined picks a printed hexagon when the
 * rib holds one of at least {@link DOWEL_MIN_PRINTED_MM}, else a filament pin.
 * Not viable when even the requested shape's smallest size has no room, as on a
 * low-profile plate without a floor.
 */
export function dowelFit(opts: {
  readonly requested: DowelShape | undefined;
  readonly floorDepthMm: number;
  readonly lowProfile: boolean | undefined;
  /** Signed fit offset added to the clearance (`connectorFitOffset`). */
  readonly fitOffsetMm?: number;
  readonly seamTrimMm?: number;
}): DowelFit {
  const clearance = Math.max(0, DOWEL_CLEARANCE + (opts.fitOffsetMm ?? 0));
  const totalHeight =
    plateProfileHeightMm(opts.lowProfile) + opts.floorDepthMm - (opts.seamTrimMm ?? 0);
  const pinLengthMm = 2 * (DOWEL_DEPTH_MM - DOWEL_END_PLAY_MM);
  const tryShape = (shape: DowelShape): DowelFit | null => {
    if (shape === 'filament') {
      const hole = FILAMENT_PIN_MM + 2 * clearance;
      const cz = placeHole(shape, hole, opts.floorDepthMm, opts.lowProfile, totalHeight);
      return cz === null
        ? null
        : {
            viable: true,
            shape,
            sizeMm: FILAMENT_PIN_MM,
            holeSizeMm: hole,
            centerZMm: cz,
            depthMm: DOWEL_DEPTH_MM,
            pinLengthMm,
          };
    }
    for (let size = DOWEL_MAX_SIZE_MM; size >= DOWEL_MIN_PRINTED_MM - 1e-9; size -= 0.1) {
      const s = Math.round(size * 10) / 10;
      const hole = s + 2 * clearance;
      const cz = placeHole(shape, hole, opts.floorDepthMm, opts.lowProfile, totalHeight);
      if (cz !== null)
        return {
          viable: true,
          shape,
          sizeMm: s,
          holeSizeMm: hole,
          centerZMm: cz,
          depthMm: DOWEL_DEPTH_MM,
          pinLengthMm,
        };
    }
    return null;
  };
  const fit =
    opts.requested !== undefined
      ? tryShape(opts.requested)
      : (tryShape('hexagon') ?? tryShape('filament'));
  return (
    fit ?? {
      viable: false,
      shape: opts.requested ?? 'filament',
      sizeMm: 0,
      holeSizeMm: 0,
      centerZMm: 0,
      depthMm: DOWEL_DEPTH_MM,
      pinLengthMm,
    }
  );
}

/** {@link dowelFit} for a plate, from the same height derivation the worker uses. */
export function dowelFitForPlate(
  params: BaseplateHeightParams & {
    readonly connectorDowelShape?: DowelShape;
    readonly connectorFitOffset?: number;
    readonly stackSeamTrimMm?: number;
  }
): DowelFit {
  return dowelFit({
    requested: params.connectorDowelShape,
    floorDepthMm: baseplateFloorDepth(params),
    lowProfile: params.lowProfileBase,
    fitOffsetMm: params.connectorFitOffset,
    seamTrimMm: params.stackSeamTrimMm,
  });
}
