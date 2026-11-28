/**
 * Bin sizes for a host page (the PrintForge drawer assistant), one size or
 * null per label. Reached through `installHubRecommend`, which loads this only
 * when a host asks.
 */

import { gridUnits, heightUnits } from '@/core/types';
import { loadBinRecommenderModel } from '../loadModel';
import { recommendBinSize } from '../recommender';

export interface SuggestedSize {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

export async function recommendSizes(params: unknown): Promise<(SuggestedSize | null)[]> {
  const p = (params ?? {}) as {
    labels?: unknown;
    drawer?: { width?: unknown; depth?: unknown; height?: unknown };
  };
  const labels = Array.isArray(p.labels)
    ? p.labels.filter((l): l is string => typeof l === 'string')
    : [];
  const drawer = {
    width: gridUnits(Number(p.drawer?.width) || 1),
    depth: gridUnits(Number(p.drawer?.depth) || 1),
    height: heightUnits(Number(p.drawer?.height) || 3),
  };
  const model = await loadBinRecommenderModel();
  return labels.map((label) => {
    const hit = recommendBinSize({ label, drawer, model });
    // The drawer-wide prior is the trivial default, not a suggestion for this label.
    if (!hit || hit.source === 'drawer') return null;
    return { width: hit.size.width, depth: hit.size.depth, height: hit.size.height };
  });
}
