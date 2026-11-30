/**
 * A baseplate cut from sheet material on a laser: a guide grid of thin bars
 * between the cells, and under it (with magnets) a support layer of the same
 * bars plus a round eye at every magnet position for the bin to stand on.
 *
 * Pure 2D in plate-local millimetres, origin at the front-left corner, Y up.
 */

import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import type { ResolvedBaseplateParams } from '@/shared/types/bin';
import { GRIDFINITY_SPEC } from '@/shared/printSettings/gridfinityGeometry';
import { forEachCell, frameCells, type CellInfo } from '@/shared/generation/cellDecomposition';
import {
  baseplateCellClassifier,
  plateCornerRadii,
  plateFootprintMm,
} from '@/shared/generation/baseplateFrame';
import { magnetPositionsForCell } from '@/shared/generation/magnetPositions';
import { flattenOutline } from '@/shared/utils/drawerOutlineGeometry';

export type LaserLayer = 'grid' | 'eyes';

export interface LaserPiece {
  readonly name: string;
  readonly layer: LaserLayer;
  /** First ring the outline, the rest holes; plate-local mm. */
  readonly rings: [number, number][][];
}

export type LaserWarning =
  | { readonly code: 'barThin'; readonly barMm: number }
  | { readonly code: 'gridTooThick'; readonly maxMm: number }
  | { readonly code: 'pieceTooBig'; readonly widthMm: number; readonly depthMm: number }
  | { readonly code: 'crossedCellsClosed'; readonly count: number };

export interface LaserOptions {
  /** Thickness of the guide grid sheet. */
  readonly gridMm: number;
  /** Play between bin foot and opening, per side. */
  readonly clearanceMm: number;
  /** Material round each magnet hole. */
  readonly eyeRimMm?: number;
  /** Largest piece the laser takes; the plate is split at bar centres to fit. */
  readonly maxPiece?: { readonly x: number; readonly y: number };
}

export interface LaserPlan {
  readonly widthMm: number;
  readonly depthMm: number;
  readonly barMm: number;
  readonly pieces: LaserPiece[];
  readonly warnings: LaserWarning[];
}

const ARC_STEPS = 12;
const MIN_BAR_MM = 2;
/** Over-tile margin tiles narrower than this get no opening. */
const MIN_TILE_MM = 8;

/** How far the bin foot is drawn in from its 41.5 mm top at height z above its bottom. */
export function footInsetAt(z: number): number {
  const { SOCKET_SMALL_TAPER: small, SOCKET_BIG_TAPER: big, SOCKET_HEIGHT: h } = GRIDFINITY_SPEC;
  const taper = small + big;
  const vertical = h - small - big;
  const zz = Math.max(0, Math.min(h, z));
  let grown: number;
  if (zz <= small) grown = zz;
  else if (zz <= small + vertical) grown = small;
  else grown = small + (zz - small - vertical);
  return taper - grown;
}

function roundedRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: { tl: number; tr: number; bl: number; br: number }
): Ring {
  const pts: [number, number][] = [];
  const corner = (cx: number, cy: number, rad: number, from: number): void => {
    if (rad <= 1e-6) {
      pts.push([cx, cy]);
      return;
    }
    for (let i = 0; i <= ARC_STEPS; i++) {
      const a = from + (i / ARC_STEPS) * (Math.PI / 2);
      pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
    }
  };
  // Counter-clockwise from the bottom-right corner.
  if (r.br > 1e-6) corner(x1 - r.br, y0 + r.br, r.br, -Math.PI / 2);
  else pts.push([x1, y0]);
  if (r.tr > 1e-6) corner(x1 - r.tr, y1 - r.tr, r.tr, 0);
  else pts.push([x1, y1]);
  if (r.tl > 1e-6) corner(x0 + r.tl, y1 - r.tl, r.tl, Math.PI / 2);
  else pts.push([x0, y1]);
  if (r.bl > 1e-6) corner(x0 + r.bl, y0 + r.bl, r.bl, Math.PI);
  else pts.push([x0, y0]);
  return pts;
}

function circle(cx: number, cy: number, r: number, steps = 32): Ring {
  const pts: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/** Convex hull, counter-clockwise (monotone chain). */
function hull(points: [number, number][]): Ring {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0)
      lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0)
      upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

const union = (polys: Polygon[]): MultiPolygon =>
  polys.length === 0 ? [] : polygonClipping.union(polys[0], ...polys.slice(1));

interface Opening {
  readonly ring: Ring;
  readonly cell: CellInfo;
  /** Opening corners, for joining the eyes to the bars. */
  readonly box: { x0: number; y0: number; x1: number; y1: number };
}

/** The laser layers of a baseplate. */
export function planLaserBaseplate(params: ResolvedBaseplateParams, opts: LaserOptions): LaserPlan {
  const warnings: LaserWarning[] = [];
  const pitchX = params.gridUnitMm;
  const pitchY = params.gridUnitMmY ?? params.gridUnitMm;
  const { widthMm, depthMm } = plateFootprintMm(params);
  const slabOffsetX = (params.paddingRight - params.paddingLeft) / 2;
  const slabOffsetY = (params.paddingBack - params.paddingFront) / 2;
  const toPlateX = (gx: number): number => gx + widthMm / 2 - slabOffsetX;
  const toPlateY = (gy: number): number => gy + depthMm / 2 - slabOffsetY;

  const socket = GRIDFINITY_SPEC.SOCKET_HEIGHT;
  if (opts.gridMm >= socket) warnings.push({ code: 'gridTooThick', maxMm: socket });
  const inset = footInsetAt(opts.gridMm);
  const gap = GRIDFINITY_SPEC.TOLERANCE;
  const shrink = gap / 2 + inset - opts.clearanceMm;
  const barMm = 2 * shrink;
  if (barMm < MIN_BAR_MM) warnings.push({ code: 'barThin', barMm });
  const openingRadius = Math.max(0.5, GRIDFINITY_SPEC.BOX_CORNER_RADIUS - inset + opts.clearanceMm);

  const plate: Polygon =
    params.outline !== undefined
      ? [flattenOutline(params.outline).map((p) => [p.x, p.y] as [number, number])]
      : [roundedRect(0, 0, widthMm, depthMm, plateCornerRadii(params))];

  const cellOpts = {
    fractionalEdgeX: params.fractionalEdgeX,
    fractionalEdgeY: params.fractionalEdgeY,
    gridUnitMm: { x: pitchX, y: pitchY },
  };
  const cells: CellInfo[] = [];
  forEachCell(params.width, params.depth, (c) => cells.push(c), cellOpts);
  if (params.overTile) {
    cells.push(
      ...frameCells(
        params.width,
        params.depth,
        {
          left: params.paddingLeft,
          right: params.paddingRight,
          front: params.paddingFront,
          back: params.paddingBack,
        },
        { x: pitchX, y: pitchY },
        MIN_TILE_MM,
        params.overTileHalfGrid,
        params.overTileHalfGridSolidLeftover,
        cellOpts
      )
    );
  }
  const classify = baseplateCellClassifier(params);
  let crossed = 0;
  const openings: Opening[] = [];
  for (const cell of cells) {
    const cls = classify(cell);
    if (cls === 'outside') continue;
    // A sheet has no floor to keep a cut-open edge cell together, so a crossed cell stays closed.
    if (cls === 'partial') {
      crossed++;
      continue;
    }
    const w = cell.widthUnits * pitchX;
    const d = cell.depthUnits * pitchY;
    const cx = toPlateX(cell.centerX);
    const cy = toPlateY(cell.centerY);
    const hw = w / 2 - shrink;
    const hd = d / 2 - shrink;
    if (hw < 2 || hd < 2) continue;
    const r = Math.min(openingRadius, hw - 0.1, hd - 0.1);
    const box = { x0: cx - hw, y0: cy - hd, x1: cx + hw, y1: cy + hd };
    openings.push({
      ring: roundedRect(box.x0, box.y0, box.x1, box.y1, { tl: r, tr: r, bl: r, br: r }),
      cell,
      box,
    });
  }
  if (crossed > 0) warnings.push({ code: 'crossedCellsClosed', count: crossed });

  const holes = union(openings.map((o) => [o.ring]));
  const grid = polygonClipping.difference(plate, holes);

  let eyes: MultiPolygon | null = null;
  if (params.magnetHoles) {
    const magnetR = params.magnetDiameter / 2;
    const rim = opts.eyeRimMm ?? 1.2;
    const lugs: Polygon[] = [];
    const magnets: Polygon[] = [];
    for (const o of openings) {
      const positions = magnetPositionsForCell(
        o.cell,
        magnetR,
        pitchX,
        pitchY,
        params.magnetAnchor
      );
      for (const [gx, gy] of positions) {
        const mx = toPlateX(gx);
        const my = toPlateY(gy);
        // Join the eye to the nearest corner of the opening, a little into the bar.
        const kx = mx < (o.box.x0 + o.box.x1) / 2 ? o.box.x0 - 0.5 : o.box.x1 + 0.5;
        const ky = my < (o.box.y0 + o.box.y1) / 2 ? o.box.y0 - 0.5 : o.box.y1 + 0.5;
        const eye = circle(mx, my, magnetR + rim);
        lugs.push([hull([...eye, [kx, ky]] as [number, number][])]);
        magnets.push([circle(mx, my, magnetR)]);
      }
    }
    const solid = polygonClipping.union(
      grid,
      ...lugs.map((l) => polygonClipping.intersection(l, plate))
    );
    eyes = magnets.length > 0 ? polygonClipping.difference(solid, union(magnets)) : solid;
  }

  const pieces: LaserPiece[] = [];
  const max = opts.maxPiece;
  const cutsX = splitLines(params, widthMm, max?.x, toPlateX, 'x');
  const cutsY = splitLines(params, depthMm, max?.y, toPlateY, 'y');
  emit(pieces, grid, 'grid', cutsX.first, cutsY.first);
  if (eyes) emit(pieces, eyes, 'eyes', cutsX.second, cutsY.second);
  for (const p of pieces) {
    const xs = p.rings[0]?.map((q) => q[0]) ?? [0];
    const ys = p.rings[0]?.map((q) => q[1]) ?? [0];
    const w = Math.max(...xs) - Math.min(...xs);
    const d = Math.max(...ys) - Math.min(...ys);
    if (max && !fits(w, d, max)) {
      warnings.push({ code: 'pieceTooBig', widthMm: w, depthMm: d });
      break;
    }
  }
  return { widthMm, depthMm, barMm, pieces, warnings };
}

const fits = (w: number, d: number, max: { x: number; y: number }): boolean =>
  (w <= max.x + 0.01 && d <= max.y + 0.01) || (w <= max.y + 0.01 && d <= max.x + 0.01);

/**
 * Where to split each layer along one axis: at bar centres (cell boundaries),
 * greedily as far as the laser reaches. The second layer avoids the first
 * layer's seams where it can, so gluing the layers bridges every seam.
 */
function splitLines(
  params: ResolvedBaseplateParams,
  total: number,
  max: number | undefined,
  toPlate: (g: number) => number,
  axis: 'x' | 'y'
): { first: number[]; second: number[] } {
  if (max === undefined || total <= max + 0.01) return { first: [0, total], second: [0, total] };
  const pitch = axis === 'x' ? params.gridUnitMm : (params.gridUnitMmY ?? params.gridUnitMm);
  const units = axis === 'x' ? params.width : params.depth;
  const bounds = new Set<number>();
  forEachCell(
    axis === 'x' ? units : 1,
    axis === 'y' ? units : 1,
    (c) => {
      const centre = axis === 'x' ? c.centerX : c.centerY;
      const size = (axis === 'x' ? c.widthUnits : c.depthUnits) * pitch;
      bounds.add(Math.round(toPlate(centre - size / 2) * 1000) / 1000);
      bounds.add(Math.round(toPlate(centre + size / 2) * 1000) / 1000);
    },
    {
      fractionalEdgeX: params.fractionalEdgeX,
      fractionalEdgeY: params.fractionalEdgeY,
      gridUnitMm: { x: params.gridUnitMm, y: pitch },
    }
  );
  const inner = [...bounds].filter((b) => b > 0.5 && b < total - 0.5).sort((a, b) => a - b);
  const greedy = (avoid: ReadonlySet<number>): number[] => {
    const cuts = [0];
    let start = 0;
    while (total - start > max + 0.01) {
      const reach = inner.filter((b) => b > start + 0.5 && b <= start + max + 0.01);
      if (reach.length === 0) break;
      const free = reach.filter((b) => !avoid.has(b));
      const pick = (free.length > 0 ? free : reach)[(free.length > 0 ? free : reach).length - 1];
      cuts.push(pick);
      start = pick;
    }
    cuts.push(total);
    return cuts;
  };
  const first = greedy(new Set());
  const second = greedy(new Set(first.slice(1, -1)));
  return { first, second };
}

function emit(
  out: LaserPiece[],
  layer: MultiPolygon,
  name: LaserLayer,
  cutsX: number[],
  cutsY: number[]
): void {
  let n = 0;
  for (let i = 0; i + 1 < cutsX.length; i++) {
    for (let j = 0; j + 1 < cutsY.length; j++) {
      const x0 = cutsX[i];
      const x1 = cutsX[i + 1];
      const y0 = cutsY[j];
      const y1 = cutsY[j + 1];
      const single = cutsX.length === 2 && cutsY.length === 2;
      const part = single
        ? layer
        : polygonClipping.intersection(layer, [
            [
              [x0, y0],
              [x1, y0],
              [x1, y1],
              [x0, y1],
            ],
          ]);
      for (const poly of part) {
        n++;
        out.push({
          name: `${name}-${String(n)}`,
          layer: name,
          rings: poly.map((ring) => ring.map((p) => [p[0], p[1]] as [number, number])),
        });
      }
    }
  }
}
