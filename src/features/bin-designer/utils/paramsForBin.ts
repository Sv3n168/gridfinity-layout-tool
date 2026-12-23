import { isFractional, STAGING_ID } from '@/core/constants';
import type { Bin, FractionalEdge, Layout } from '@/core/types';
import { defaultsForNewDesign } from '@/features/bin-designer/store/helpers';
import type { BinParams } from '@/features/bin-designer/types';
import { hasDetachableFeet } from '@/features/bin-designer/types/base';
import { withSyncedLidHeight } from '@/features/bin-designer/utils/lidHeightUnits';
import { computeMatchedFootLattice, edgeForPosition } from '@/shared/utils/fractionalEdge';

type LayoutUnits = Pick<Layout, 'drawer' | 'gridUnitMm' | 'heightUnitMm'>;

export interface NewBinSize {
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly fractionalEdgeX?: FractionalEdge;
  readonly fractionalEdgeY?: FractionalEdge;
}

/**
 * Params of a fresh design sized for a layout bin. `source` is the placed bin,
 * whose position decides the foot lattice; a stashed or unknown one has none.
 *
 * Overhang is left off: a layout bin's overhang is resolved at export time from
 * its `extendToMargin` flag (`resolveBinOverhang`), not stored on the design.
 */
export function paramsForNewBin(
  size: NewBinSize,
  source: Bin | undefined,
  layout: LayoutUnits
): BinParams {
  const defaults = defaultsForNewDesign();
  const lattice =
    source === undefined || source.layerId === STAGING_ID
      ? {}
      : computeMatchedFootLattice(
          {
            width: size.width,
            depth: size.depth,
            halfSockets: defaults.base.halfSockets,
            detachableFeet: hasDetachableFeet(defaults.base),
          },
          layout.drawer,
          [{ x: source.x, y: source.y }]
        );
  return withSyncedLidHeight({
    ...defaults,
    base: { ...defaults.base, ...lattice },
    width: size.width,
    depth: size.depth,
    height: size.height,
    ...(isFractional(size.width) && size.fractionalEdgeX
      ? { fractionalEdgeX: size.fractionalEdgeX }
      : {}),
    ...(isFractional(size.depth) && size.fractionalEdgeY
      ? { fractionalEdgeY: size.fractionalEdgeY }
      : {}),
    fractionalEdgeManualX: false,
    fractionalEdgeManualY: false,
    gridUnitMm: layout.gridUnitMm,
    heightUnitMm: layout.heightUnitMm,
  });
}

/** Params of the plain bin a layout bin without a design stands for. */
export function paramsForBin(
  bin: Bin,
  layout: LayoutUnits & Pick<Layout, 'gridUnitMmY'>
): BinParams {
  const { drawer } = layout;
  const placed = bin.layerId !== STAGING_ID;
  const params = paramsForNewBin(
    {
      width: bin.width,
      depth: bin.depth,
      height: bin.height,
      ...(placed
        ? {
            fractionalEdgeX: edgeForPosition(bin.x, drawer.width, drawer.fractionalEdgeX),
            fractionalEdgeY: edgeForPosition(bin.y, drawer.depth, drawer.fractionalEdgeY),
          }
        : {}),
    },
    bin,
    layout
  );
  return { ...params, gridUnitMmY: layout.gridUnitMmY };
}
