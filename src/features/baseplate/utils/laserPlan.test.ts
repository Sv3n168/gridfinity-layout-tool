import { describe, expect, it } from 'vitest';
import { mm } from '@gridfinity/branded-types';
import { buildFullParams } from './buildFullParams';
import { footInsetAt, planLaserBaseplate, type LaserPiece } from './laserPlan';

const stored = (over: Record<string, unknown> = {}) => ({
  magnetHoles: false,
  magnetDiameter: mm(6.5),
  magnetDepth: mm(2.4),
  paddingLeft: mm(0),
  paddingRight: mm(0),
  paddingFront: mm(0),
  paddingBack: mm(0),
  cornerRadius: mm(0),
  ...over,
});

const area = (ring: [number, number][]): number => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
};
const bbox = (piece: LaserPiece): { x0: number; y0: number; x1: number; y1: number } => {
  const pts = piece.rings[0] ?? [];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const holeWidths = (piece: LaserPiece): number[] =>
  piece.rings.slice(1).map((r) => {
    const xs = r.map((p) => p[0]);
    return Math.max(...xs) - Math.min(...xs);
  });

describe('footInsetAt', () => {
  it('follows the 0.8 / 1.8 / 2.15 foot profile', () => {
    expect(footInsetAt(0)).toBeCloseTo(2.95, 6);
    expect(footInsetAt(0.8)).toBeCloseTo(2.15, 6);
    expect(footInsetAt(2)).toBeCloseTo(2.15, 6);
    expect(footInsetAt(3)).toBeCloseTo(1.75, 6);
    expect(footInsetAt(4.75)).toBeCloseTo(0, 6);
    expect(footInsetAt(9)).toBeCloseTo(0, 6);
  });
});

describe('planLaserBaseplate', () => {
  it('cuts one opening per cell, sized to the foot at the sheet top plus play', () => {
    const params = buildFullParams(stored(), 3, 2, 42, 'end', 'end');
    const plan = planLaserBaseplate(params, { gridMm: 3, clearanceMm: 0.25 });
    expect(plan.pieces).toHaveLength(1);
    const grid = plan.pieces[0];
    expect(grid.layer).toBe('grid');
    expect(grid.rings).toHaveLength(1 + 6);
    // Opening = 42 − 0.5 − 2·1.75 + 2·0.25 = 38.5, so the bar between two cells is 3.5.
    for (const w of holeWidths(grid)) expect(w).toBeCloseTo(38.5, 1);
    expect(plan.barMm).toBeCloseTo(3.5, 6);
    const b = bbox(grid);
    expect(b.x1 - b.x0).toBeCloseTo(126, 3);
    expect(b.y1 - b.y0).toBeCloseTo(84, 3);
    expect(plan.warnings).toEqual([]);
  });

  it('adds a support layer with four eyes per cell, each holding a magnet hole', () => {
    const params = buildFullParams(stored({ magnetHoles: true }), 2, 1, 42, 'end', 'end');
    const plan = planLaserBaseplate(params, { gridMm: 3, clearanceMm: 0.25 });
    const eyes = plan.pieces.filter((p) => p.layer === 'eyes');
    expect(eyes).toHaveLength(1);
    const layer = eyes[0];
    const holes = layer.rings.slice(1);
    const magnets = holes.filter((r) => Math.abs(area(r) - Math.PI * 3.25 * 3.25) < 1.5);
    expect(magnets).toHaveLength(8);
    // The eyes sit at ±13 mm from each cell centre (cell 1 centre at 21, 21).
    const centres = magnets.map((r) => {
      const xs = r.map((p) => p[0]);
      const ys = r.map((p) => p[1]);
      return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    });
    expect(
      centres.some(([x, y]) => Math.abs((x ?? 0) - 8) < 0.05 && Math.abs((y ?? 0) - 8) < 0.05)
    ).toBe(true);
    // The rest of each opening stays open, a little smaller than the grid's.
    const openings = holes.filter((r) => area(r) > 500);
    expect(openings).toHaveLength(2);
    const gridOpening = 38.5 * 38.5;
    for (const o of openings) expect(area(o)).toBeLessThan(gridOpening);
  });

  it('follows padding and rounded corners like the printed plate', () => {
    const params = buildFullParams(
      stored({ paddingLeft: mm(5), paddingBack: mm(7), cornerRadius: mm(6) }),
      2,
      2,
      42,
      'end',
      'end'
    );
    const plan = planLaserBaseplate(params, { gridMm: 3, clearanceMm: 0.25 });
    const b = bbox(plan.pieces[0]);
    expect(b.x1 - b.x0).toBeCloseTo(89, 3);
    expect(b.y1 - b.y0).toBeCloseTo(91, 3);
    // Rounded corners take material away from the full rectangle.
    expect(area(plan.pieces[0].rings[0] ?? [])).toBeLessThan(89 * 91 - 4);
  });

  it('keeps half cells as openings of their own', () => {
    const params = buildFullParams(stored(), 2.5, 1, 42, 'end', 'end');
    const plan = planLaserBaseplate(params, { gridMm: 3, clearanceMm: 0.25 });
    const widths = holeWidths(plan.pieces[0]).sort((a, b) => a - b);
    expect(widths).toHaveLength(3);
    expect(widths[0]).toBeCloseTo(21 - 3.5, 1);
  });

  it('splits at bar centres to fit the laser, with the layers’ seams apart', () => {
    const params = buildFullParams(stored({ magnetHoles: true }), 8, 2, 42, 'end', 'end');
    const max = { x: 200, y: 200 };
    const plan = planLaserBaseplate(params, { gridMm: 3, clearanceMm: 0.25, maxPiece: max });
    expect(plan.warnings.filter((w) => w.code === 'pieceTooBig')).toEqual([]);
    const grid = plan.pieces.filter((p) => p.layer === 'grid');
    const eyes = plan.pieces.filter((p) => p.layer === 'eyes');
    expect(grid.length).toBeGreaterThanOrEqual(2);
    for (const p of plan.pieces) {
      const b = bbox(p);
      expect(b.x1 - b.x0).toBeLessThanOrEqual(200.01);
    }
    const seams = (ps: LaserPiece[]): number[] =>
      ps.map((p) => Math.round(bbox(p).x1 * 100) / 100).filter((x) => x < 335);
    const gridSeams = seams(grid);
    for (const s of seams(eyes)) expect(gridSeams).not.toContain(s);
    // Every seam lies on a cell boundary, in the middle of a bar.
    for (const s of gridSeams) expect(s % 42).toBeCloseTo(0, 3);
  });

  it('warns when the grid is as thick as the foot is tall, or the bars get thin', () => {
    const params = buildFullParams(stored(), 1, 1, 42, 'end', 'end');
    const thick = planLaserBaseplate(params, { gridMm: 5, clearanceMm: 0.25 });
    expect(thick.warnings.map((w) => w.code)).toContain('gridTooThick');
    expect(thick.warnings.map((w) => w.code)).toContain('barThin');
  });
});
