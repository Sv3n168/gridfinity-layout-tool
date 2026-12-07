import { describe, expect, it } from 'vitest';
import { dowelFit, dowelOutline, ribHalfWidthMm } from './dowelConnector';

describe('dowelFit', () => {
  it('follows the measured rib section of a floorless plate', () => {
    expect(ribHalfWidthMm(0, 0, false)).toBeCloseTo(2.85);
    expect(ribHalfWidthMm(1.5, 0, false)).toBeCloseTo(2.15);
    expect(ribHalfWidthMm(4.65, 0, false)).toBeCloseTo(0);
    expect(ribHalfWidthMm(1, 2, false)).toBe(Infinity);
  });

  it('takes a filament pin on a plain plate, where no printed pin is worth it', () => {
    const fit = dowelFit({ requested: undefined, floorDepthMm: 0, lowProfile: false });
    expect(fit.viable).toBe(true);
    expect(fit.shape).toBe('filament');
    expect(fit.holeSizeMm).toBeCloseTo(2.05);
  });

  it('a floor makes room for a printed hexagon', () => {
    const fit = dowelFit({ requested: undefined, floorDepthMm: 2.9, lowProfile: false });
    expect(fit.shape).toBe('hexagon');
    expect(fit.sizeMm).toBeGreaterThanOrEqual(3);
    // The whole hole stays inside the rib with the wall around it.
    for (const [x, z] of dowelOutline('hexagon', fit.holeSizeMm)) {
      expect(Math.abs(x) + 0.8).toBeLessThanOrEqual(
        ribHalfWidthMm(fit.centerZMm + z, 2.9, false) + 1e-6
      );
    }
  });

  it('a low-profile plate without a floor has no room at all', () => {
    expect(dowelFit({ requested: undefined, floorDepthMm: 0, lowProfile: true }).viable).toBe(
      false
    );
  });

  it('a hexagon has its flats top and bottom', () => {
    const pts = dowelOutline('hexagon', 4);
    const top = Math.max(...pts.map((p) => p[1]));
    expect(pts.filter((p) => Math.abs(p[1] - top) < 1e-9)).toHaveLength(2);
    expect(top).toBeCloseTo(2);
  });
});
