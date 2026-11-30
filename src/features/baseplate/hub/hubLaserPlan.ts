/**
 * The laser plan of the open layout's baseplate, built the way the printed
 * export builds its params, so both cut the same plate.
 */

import { useLayoutStore } from '@/core/store/layout';
import { useSettingsStore } from '@/core/store/settings';
import { DEFAULT_BASEPLATE_PARAMS } from '@/core/baseplateDefaults';
import { effectiveGridUnitMmY } from '@/core/types';
import { buildFullParams } from '../utils/buildFullParams';
import { planLaserBaseplate, type LaserOptions, type LaserPlan } from '../utils/laserPlan';

export interface LaserPlanRequest extends LaserOptions {
  /** A 2 × 1 test piece with the layout's magnets, to try play and kerf. */
  readonly sample?: boolean;
}

export interface LaserPlanResult extends LaserPlan {
  readonly name: string;
  readonly magnets: boolean;
  readonly magnetDiameterMm: number;
}

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

export function readLaserRequest(raw: unknown): LaserPlanRequest {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const max = (typeof r.maxPiece === 'object' && r.maxPiece !== null ? r.maxPiece : null) as Record<
    string,
    unknown
  > | null;
  return {
    gridMm: Math.min(20, Math.max(0.5, num(r.gridMm, 3))),
    clearanceMm: Math.min(2, Math.max(0, num(r.clearanceMm, 0.25))),
    eyeRimMm: Math.min(5, Math.max(0.5, num(r.eyeRimMm, 1.2))),
    maxPiece: max
      ? { x: Math.max(20, num(max.x, 300)), y: Math.max(20, num(max.y, 300)) }
      : undefined,
    sample: r.sample === true,
  };
}

export function laserPlanForLayout(raw: unknown): LaserPlanResult {
  const req = readLaserRequest(raw);
  const { layout } = useLayoutStore.getState();
  const stored = layout.baseplateParams ?? DEFAULT_BASEPLATE_PARAMS;
  const nozzle = useSettingsStore.getState().settings.printSettings.nozzleSizeMm;
  const params = req.sample
    ? buildFullParams(
        {
          ...stored,
          syncWithLayout: false,
          baseplateWidth: 2,
          baseplateDepth: 1,
          paddingLeft: 0,
          paddingRight: 0,
          paddingFront: 0,
          paddingBack: 0,
          cornerRadius: 0,
          cornerRadii: undefined,
          overTile: false,
        } as typeof stored,
        2,
        1,
        layout.gridUnitMm,
        'end',
        'end',
        nozzle,
        undefined,
        layout.magnetAnchor,
        effectiveGridUnitMmY(layout)
      )
    : buildFullParams(
        stored,
        layout.drawer.width,
        layout.drawer.depth,
        layout.gridUnitMm,
        layout.drawer.fractionalEdgeX ?? 'end',
        layout.drawer.fractionalEdgeY ?? 'end',
        nozzle,
        layout.drawer.outline,
        layout.magnetAnchor,
        effectiveGridUnitMmY(layout),
        layout.drawer.gridShiftX ?? 0,
        layout.drawer.gridShiftY ?? 0,
        layout.lowProfileBase
      );
  const plan = planLaserBaseplate(params, req);
  return {
    ...plan,
    name: req.sample ? 'Probestück' : layout.name,
    magnets: params.magnetHoles,
    magnetDiameterMm: params.magnetDiameter,
  };
}
