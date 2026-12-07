/**
 * The open layout's bins as plain sizes, for the hub's laser box tool: it cuts
 * a box per bin and a guide grid the size of the drawer.
 */

import { useLayoutStore } from '@/core/store/layout';
import { STAGING_ID } from '@/core/constants';
import { effectiveGridUnitMmY } from '@/core/types';

export interface LayoutBinsResult {
  readonly name: string;
  readonly gridUnitMm: number;
  readonly gridUnitMmY: number;
  readonly heightUnitMm: number;
  readonly drawer: { readonly width: number; readonly depth: number };
  readonly bins: readonly {
    readonly label: string;
    readonly width: number;
    readonly depth: number;
    readonly height: number;
  }[];
}

export function layoutBinsForLaser(): LayoutBinsResult {
  const { layout } = useLayoutStore.getState();
  return {
    name: layout.name,
    gridUnitMm: layout.gridUnitMm,
    gridUnitMmY: effectiveGridUnitMmY(layout),
    heightUnitMm: layout.heightUnitMm,
    drawer: { width: layout.drawer.width, depth: layout.drawer.depth },
    bins: layout.bins
      .filter((b) => b.layerId !== STAGING_ID)
      .map((b) => ({ label: b.label, width: b.width, depth: b.depth, height: b.height })),
  };
}
