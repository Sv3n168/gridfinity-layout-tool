/**
 * Geometry of the dowel connector (`connectorStyle: 'dowel'`): the blind hole
 * cut on each side of a seam junction, and the loose pin. Sizes come from
 * `dowelFit` in `@/shared/constants/dowelConnector`.
 */

import { draw, rotate, translate } from 'brepjs';
import type { Shape3D } from 'brepjs';
import { dowelOutline, type DowelFit } from '@/shared/constants/dowelConnector';
import { COPLANAR_MARGIN, sketch } from './generatorTypes';

/** The shape's outline extruded along +Z over [z0, z0 + length]; x along the seam, y up. */
function prismAlongZ(fit: DowelFit, size: number, z0: number, length: number): Shape3D {
  const pts = dowelOutline(fit.shape, size);
  const first = pts[0] ?? [0, 0];
  let d = draw(first);
  for (const p of pts.slice(1)) d = d.lineTo(p);
  return sketch(d.close(), 'XY', z0).extrude(length);
}

/**
 * Blind hole into one piece at a seam junction, in the connector frame of
 * `buildConnectors`: plate top at z = 0, bottom at −totalHeight, the seam wall
 * at `wall` on the protrude axis, `bp` along the seam, `dir` pointing out of
 * the piece. Opens COPLANAR_MARGIN past the wall so the cut is clean.
 */
export function makeDowelHole(
  protrudeAxis: 'x' | 'y',
  wall: number,
  bp: number,
  dir: -1 | 1,
  fit: DowelFit,
  totalHeight: number
): Shape3D {
  const ext = COPLANAR_MARGIN;
  // Local frame: x along the seam, y up, z out of the piece (into −z is inwards).
  const local = prismAlongZ(fit, fit.holeSizeMm, -fit.depthMm, fit.depthMm + ext);
  // +90° about X: local y → world z, local z → −world y.
  const upright = rotate(local, 90, { axis: [1, 0, 0] });
  local.delete();
  // Now "out of the piece" is −y. Turn it onto `dir` along the protrude axis.
  let turned: Shape3D;
  if (protrudeAxis === 'y') {
    turned = dir === -1 ? upright : rotate(upright, 180, { axis: [0, 0, 1] });
  } else {
    // −y → +x is +90° about Z, −y → −x is −90°; the seam axis lands on y either way.
    turned = rotate(upright, dir === 1 ? 90 : -90, { axis: [0, 0, 1] });
  }
  if (turned !== upright) upright.delete();
  const z = fit.centerZMm - totalHeight;
  const at: [number, number, number] = protrudeAxis === 'x' ? [wall, bp, z] : [bp, wall, z];
  const placed = translate(turned, at);
  turned.delete();
  return placed;
}

/** The loose pin, lying on a flat on the bed (z from 0), centred in x and y, length along x. */
export function buildDowelPin(fit: DowelFit): Shape3D {
  const along = prismAlongZ(fit, fit.sizeMm, -fit.pinLengthMm / 2, fit.pinLengthMm);
  // +90° about X puts the outline's up on z; +90° about Z then lays the length along x.
  const upright = rotate(along, 90, { axis: [1, 0, 0] });
  along.delete();
  const laid = rotate(upright, 90, { axis: [0, 0, 1] });
  upright.delete();
  const bottom = Math.min(...dowelOutline(fit.shape, fit.sizeMm).map((p) => p[1]));
  const lifted = translate(laid, [0, 0, -bottom]);
  laid.delete();
  return lifted;
}
