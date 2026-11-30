import { beforeEach, describe, expect, it } from 'vitest';
import { resetAllStores } from '@/test/testUtils';
import { laserPlanForLayout, readLaserRequest } from './hubLaserPlan';

beforeEach(() => {
  resetAllStores();
});

describe('hubLaserPlan', () => {
  it('clamps what a host sends', () => {
    expect(readLaserRequest({ gridMm: -1, clearanceMm: 9, maxPiece: { x: 5, y: 'a' } })).toEqual({
      gridMm: 0.5,
      clearanceMm: 2,
      eyeRimMm: 1.2,
      maxPiece: { x: 20, y: 300 },
      sample: false,
    });
    expect(readLaserRequest(null).gridMm).toBe(3);
  });

  it('plans the open layout, and a 2 × 1 test piece on request', () => {
    const plan = laserPlanForLayout({ gridMm: 3, clearanceMm: 0.25 });
    expect(plan.pieces.length).toBeGreaterThan(0);
    const sample = laserPlanForLayout({ gridMm: 3, clearanceMm: 0.25, sample: true });
    expect(sample.widthMm).toBeCloseTo(84, 3);
    expect(sample.depthMm).toBeCloseTo(42, 3);
    expect(sample.pieces.find((p) => p.layer === 'grid')?.rings).toHaveLength(3);
  });
});
