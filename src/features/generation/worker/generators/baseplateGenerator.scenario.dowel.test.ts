// @vitest-environment node
/**
 * Dowel connector (`connectorStyle: 'dowel'`) against the real kernel. A
 * bounding box or a watertight mesh would pass with the holes in the wrong
 * place, so these measure material: what the holes remove, and where a pin
 * seated across the seam sits.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { draw, intersect, measureVolume, rotate, translate } from 'brepjs';
import type { Shape3D } from 'brepjs';
import { isOk } from '@/core/result';
import type { ResolvedBaseplateParams } from '@/shared/types/bin';
import { dowelFitForPlate, dowelOutline, type DowelFit } from '@/shared/constants/dowelConnector';
import { initTestKernel } from '@/test/initTestKernel';
import { sketch } from './generatorTypes';
import { assertWatertight } from './__kernel-tests__/meshAssertions';
import type {
  buildBaseplateSolid as BuildBaseplateSolid,
  generateBaseplate as GenerateBaseplate,
  exportConnectorKey as ExportConnectorKey,
} from './baseplateGenerator';

let buildBaseplateSolid: typeof BuildBaseplateSolid;
let generateBaseplate: typeof GenerateBaseplate;
let exportConnectorKey: typeof ExportConnectorKey;

beforeAll(async () => {
  await initTestKernel();
  const mod = await import('./baseplateGenerator');
  buildBaseplateSolid = mod.buildBaseplateSolid;
  generateBaseplate = mod.generateBaseplate;
  exportConnectorKey = mod.exportConnectorKey;
}, 60_000);

const volumeOf = (shape: Shape3D): number => {
  const v = measureVolume(shape);
  if (!isOk(v)) throw new Error('measureVolume failed');
  return v.value;
};

function sharedVolume(a: Shape3D, b: Shape3D): number {
  const common = intersect(a, b);
  if (!isOk(common)) throw new Error('intersect failed');
  try {
    return volumeOf(common.value);
  } finally {
    common.value.delete();
  }
}

/** A 2 × 3 piece in the middle of a split row: join seams left and right, 2 junctions each. */
function piece(over: Partial<ResolvedBaseplateParams> = {}): ResolvedBaseplateParams {
  return {
    width: 2,
    depth: 3,
    gridUnitMm: 42,
    magnetHoles: false,
    magnetDiameter: 6.5,
    magnetDepth: 2.4,
    paddingLeft: 0,
    paddingRight: 0,
    paddingFront: 0,
    paddingBack: 0,
    fractionalEdgeX: 'end',
    fractionalEdgeY: 'end',
    lightweight: true,
    edges: { left: 'join', right: 'join', front: 'exterior', back: 'exterior' },
    connectorNubs: true,
    connectorStyle: 'dowel',
    ...over,
  };
}

const HALF_W = 42;
const JUNCTIONS_Y = [-21, 21];

function polygonArea(pts: ReadonlyArray<[number, number]>): number {
  let a = 0;
  pts.forEach(([x, y], i) => {
    const [nx, ny] = pts[(i + 1) % pts.length] ?? [0, 0];
    a += x * ny - nx * y;
  });
  return Math.abs(a) / 2;
}

/** A prism of the pin's outline along world x over [x0, x1], at seam position y. */
function pinAlongX(fit: DowelFit, size: number, x0: number, x1: number, y: number): Shape3D {
  const pts = dowelOutline(fit.shape, size);
  let d = draw(pts[0] ?? [0, 0]);
  for (const p of pts.slice(1)) d = d.lineTo(p);
  const along = sketch(d.close(), 'XY', x0).extrude(x1 - x0);
  const up = rotate(along, 90, { axis: [1, 0, 0] });
  along.delete();
  const laid = rotate(up, 90, { axis: [0, 0, 1] });
  up.delete();
  const placed = translate(laid, [0, y, fit.centerZMm]);
  laid.delete();
  return placed;
}

const CASES: ReadonlyArray<[string, Partial<ResolvedBaseplateParams>, string]> = [
  ['plain plate', {}, 'filament'],
  ['magnet floor', { magnetHoles: true }, 'hexagon'],
  [
    'solid floor, round pin',
    { solidFloor: true, solidFloorThickness: 2, connectorDowelShape: 'circle' },
    'circle',
  ],
  [
    'thick floor, triangle',
    { solidFloor: true, solidFloorThickness: 5, connectorDowelShape: 'triangle' },
    'triangle',
  ],
];

describe('dowel connector', () => {
  it.each(CASES)(
    '%s: the holes remove exactly their own volume',
    (_label, over, shape) => {
      const params = piece(over);
      const fit = dowelFitForPlate(params);
      expect(fit.viable).toBe(true);
      expect(fit.shape).toBe(shape);
      const cut = buildBaseplateSolid(params, false);
      const stock = buildBaseplateSolid(piece({ ...over, connectorNubs: false }), false);
      try {
        const removed = volumeOf(stock) - volumeOf(cut);
        const holes = 4;
        const expected = holes * polygonArea(dowelOutline(fit.shape, fit.holeSizeMm)) * fit.depthMm;
        // A hole breaking into a pocket or out of the rib removes less than its volume.
        expect(removed).toBeGreaterThan(0);
        expect(Math.abs(removed - expected) / expected).toBeLessThan(0.01);
      } finally {
        cut.delete();
        stock.delete();
      }
    },
    120_000
  );

  it.each(CASES)(
    '%s: a pin seated across the seam meets its hole on both sides',
    (_label, over) => {
      const params = piece(over);
      const fit = dowelFitForPlate(params);
      const cut = buildBaseplateSolid(params, false);
      const stock = buildBaseplateSolid(piece({ ...over, connectorNubs: false }), false);
      try {
        const reach = fit.pinLengthMm / 2;
        for (const y of JUNCTIONS_Y) {
          // The halves that sit in this piece when a neighbour joins on either side.
          for (const [x0, x1] of [
            [HALF_W - reach, HALF_W],
            [-HALF_W, -HALF_W + reach],
          ] as const) {
            const pin = pinAlongX(fit, fit.sizeMm, x0, x1, y);
            try {
              expect(sharedVolume(cut, pin)).toBeLessThan(0.01);
              // Anti-vacuity: the same pin in the uncut plate is buried in plastic.
              expect(sharedVolume(stock, pin)).toBeCloseTo(volumeOf(pin), 1);
            } finally {
              pin.delete();
            }
          }
        }
      } finally {
        cut.delete();
        stock.delete();
      }
    },
    120_000
  );

  it('front and back seams take their pins along y', () => {
    const over = { magnetHoles: true } as const;
    const params = piece({
      ...over,
      width: 3,
      depth: 2,
      edges: { left: 'exterior', right: 'exterior', front: 'join', back: 'join' },
    });
    const fit = dowelFitForPlate(params);
    const cut = buildBaseplateSolid(params, false);
    try {
      const reach = fit.pinLengthMm / 2;
      for (const x of [-21, 21]) {
        for (const [y0, y1] of [
          [HALF_W - reach, HALF_W],
          [-HALF_W, -HALF_W + reach],
        ] as const) {
          const alongX = pinAlongX(fit, fit.sizeMm, y0, y1, 0);
          const turned = rotate(alongX, 90, { axis: [0, 0, 1] });
          alongX.delete();
          // Turning about z maps world x onto y and y onto −x.
          const pin = translate(turned, [x, 0, 0]);
          turned.delete();
          try {
            expect(sharedVolume(cut, pin)).toBeLessThan(0.01);
          } finally {
            pin.delete();
          }
        }
      }
    } finally {
      cut.delete();
    }
  }, 120_000);

  it('the exported plate stays watertight', () => {
    assertWatertight(
      generateBaseplate(piece({ magnetHoles: true }), () => {}, true),
      'dowel plate'
    );
  }, 120_000);

  it('a low-profile plate without a floor cuts no holes', () => {
    const params = piece({ lowProfileBase: true });
    expect(dowelFitForPlate(params).viable).toBe(false);
    const cut = buildBaseplateSolid(params, false);
    const stock = buildBaseplateSolid(piece({ lowProfileBase: true, connectorNubs: false }), false);
    try {
      expect(volumeOf(cut)).toBeCloseTo(volumeOf(stock), 3);
    } finally {
      cut.delete();
      stock.delete();
    }
  }, 120_000);

  it('the printed pin is the fitted shape and length, lying on the bed', async () => {
    const { fileName, data } = await exportConnectorKey(piece({ magnetHoles: true }), 'stl');
    expect(fileName).toBe('dowel_pin.stl');
    const view = new DataView(data);
    const n = view.getUint32(80, true);
    let minZ = Infinity;
    let maxX = -Infinity;
    let minX = Infinity;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        const o = 84 + i * 50 + 12 + k * 12;
        minX = Math.min(minX, view.getFloat32(o, true));
        maxX = Math.max(maxX, view.getFloat32(o, true));
        minZ = Math.min(minZ, view.getFloat32(o + 8, true));
      }
    }
    const fit = dowelFitForPlate(piece({ magnetHoles: true }));
    expect(minZ).toBeCloseTo(0, 3);
    expect(maxX - minX).toBeCloseTo(fit.pinLengthMm, 2);
  }, 60_000);
});
