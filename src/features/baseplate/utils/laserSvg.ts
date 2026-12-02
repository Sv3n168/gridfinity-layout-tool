/**
 * A laser plan as one SVG at true millimetre size: each layer's pieces in a
 * row of their own, cut lines in red, Y flipped once because SVG counts down.
 */

import type { LaserPiece, LaserPlan } from './laserPlan';

const GAP_MM = 6;
const CUT_COLOR = '#ff0000';

const num = (v: number): string => {
  const r = Number(v.toFixed(3));
  return Object.is(r, -0) ? '0' : String(r);
};

function box(p: LaserPiece): { x0: number; y0: number; x1: number; y1: number } {
  const pts = p.rings[0] ?? [];
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export function laserPlanSvg(plan: LaserPlan): string {
  const rows: { piece: LaserPiece; dx: number; dy: number }[] = [];
  let y = 0;
  let width = 0;
  for (const layer of ['grid', 'eyes'] as const) {
    const pieces = plan.pieces.filter((p) => p.layer === layer);
    if (pieces.length === 0) continue;
    let x = 0;
    let rowH = 0;
    for (const piece of pieces) {
      const b = box(piece);
      rows.push({ piece, dx: x - b.x0, dy: y - b.y0 });
      x += b.x1 - b.x0 + GAP_MM;
      rowH = Math.max(rowH, b.y1 - b.y0);
    }
    width = Math.max(width, x - GAP_MM);
    y += rowH + GAP_MM;
  }
  const height = Math.max(0, y - GAP_MM);
  const paths = rows
    .map(({ piece, dx, dy }) => {
      const d = piece.rings
        .map(
          (ring) =>
            ring
              .map(
                ([px, py], i) => `${i === 0 ? 'M' : 'L'}${num(px + dx)} ${num(height - (py + dy))}`
              )
              .join(' ') + ' Z'
        )
        .join(' ');
      return `  <path id="${piece.name}" d="${d}" fill="none" stroke="${CUT_COLOR}" stroke-width="0.05" fill-rule="evenodd"/>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}mm" height="${num(height)}mm" viewBox="0 0 ${num(width)} ${num(height)}">
${paths}
</svg>
`;
}
