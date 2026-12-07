import { describe, expect, it, vi } from 'vitest';

vi.mock('../loadModel', () => ({
  loadBinRecommenderModel: () => Promise.resolve({ model: true }),
}));
vi.mock('../recommender', () => ({
  recommendBinSize: ({ label }: { label: string }) =>
    label === 'screws'
      ? { size: { width: 1, depth: 2, height: 3 }, p: 0.6, n: 40, source: 'label' }
      : label === 'blank'
        ? { size: { width: 1, depth: 1, height: 3 }, p: 0.3, n: 90, source: 'drawer' }
        : null,
}));

import { recommendSizes } from './hubRecommend';

describe('recommendSizes', () => {
  it('suggests a size per label and leaves the drawer prior out', async () => {
    const out = await recommendSizes({
      labels: ['screws', 'blank', 'nothing'],
      drawer: { width: 8, depth: 6, height: 6 },
    });
    expect(out).toEqual([{ width: 1, depth: 2, height: 3 }, null, null]);
  });

  it('copes with missing params', async () => {
    expect(await recommendSizes(undefined)).toEqual([]);
  });
});
