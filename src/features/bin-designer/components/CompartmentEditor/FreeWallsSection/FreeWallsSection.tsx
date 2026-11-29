import { useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Button, Stepper } from '@/design-system';
import { useDesignerStore } from '@/features/bin-designer/store';
import { useTranslation } from '@/i18n';
import type { FreeWall } from '@/features/bin-designer/types';
import { getInteriorDims } from '@/features/bin-designer/utils/dividerAngle';
import { labelTabInteriorDims } from '@/shared/utils/labelTabPlan';
import { resolveBinFloorMm } from '@/shared/utils/slotMath';
import {
  FREE_WALL_LIMITS,
  defaultFreeWall,
  fitWallsInside,
  freeWallAngleDeg,
  freeWallLength,
  snapFreeWallPoint,
  wallsOutside,
  withLengthAndAngle,
} from '@/features/bin-designer/utils/freeWalls';
import { Hint, SubHeader } from '../../panel/shared';

type Grab = {
  readonly id: string;
  readonly part: 'start' | 'end' | 'body';
  readonly x: number;
  readonly y: number;
};

const SNAP_MM = 2;
const ENDS: readonly ('start' | 'end')[] = ['start', 'end'];
const VIEW_PX = 240;

export function FreeWallsSection() {
  const t = useTranslation();
  const { params, setFreeWalls } = useDesignerStore(
    useShallow((s) => ({ params: s.params, setFreeWalls: s.setFreeWalls }))
  );
  const stored = params.freeWalls;
  const walls = useMemo(() => stored ?? [], [stored]);
  const { innerW, innerD } = useMemo(() => getInteriorDims(params), [params]);
  const interiorHeight = Math.max(
    FREE_WALL_LIMITS.minHeightMm,
    (labelTabInteriorDims(params)?.interiorHeight ?? 20) - resolveBinFloorMm(params)
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<readonly FreeWall[] | null>(null);
  const [grab, setGrab] = useState<Grab | null>(null);

  if (params.style === 'slotted' || innerW <= 0 || innerD <= 0) return null;

  const shown = draft ?? walls;
  const selected = shown.find((w) => w.id === selectedId) ?? null;
  const scale = VIEW_PX / Math.max(innerW, innerD);

  const commit = (next: readonly FreeWall[]): void => {
    setDraft(null);
    setFreeWalls(next);
  };
  const replace = (list: readonly FreeWall[], wall: FreeWall): FreeWall[] =>
    list.map((w) => (w.id === wall.id ? wall : w));

  const toMm = (e: ReactPointerEvent): { x: number; y: number } | null => {
    const target = e.currentTarget;
    const el = target instanceof SVGSVGElement ? target : (target as SVGElement).ownerSVGElement;
    const ctm = el?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: innerD - p.y };
  };

  const onDown = (e: ReactPointerEvent, id: string, part: Grab['part']): void => {
    const at = toMm(e);
    if (!at) return;
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    setGrab({ id, part, x: at.x, y: at.y });
    setSelectedId(id);
    setDraft(walls);
  };

  const onMove = (e: ReactPointerEvent): void => {
    const g = grab;
    const at = toMm(e);
    if (!g || !at || !draft) return;
    const wall = walls.find((w) => w.id === g.id);
    if (!wall) return;
    const others = walls.filter((w) => w.id !== g.id);
    const snap = (x: number, y: number): { x: number; y: number } =>
      e.altKey
        ? snapFreeWallPoint(x, y, innerW, innerD, [], 0, 0.1)
        : snapFreeWallPoint(x, y, innerW, innerD, others, SNAP_MM);
    let next: FreeWall;
    if (g.part === 'start') {
      const p = snap(at.x, at.y);
      next = { ...wall, x0: p.x, y0: p.y };
    } else if (g.part === 'end') {
      const p = snap(at.x, at.y);
      next = { ...wall, x1: p.x, y1: p.y };
    } else {
      const p = snap(wall.x0 + at.x - g.x, wall.y0 + at.y - g.y);
      const dx = p.x - wall.x0;
      const dy = p.y - wall.y0;
      next = { ...wall, x0: p.x, y0: p.y, x1: wall.x1 + dx, y1: wall.y1 + dy };
    }
    setDraft(replace(walls, next));
  };

  const onUp = (): void => {
    if (!grab) return;
    setGrab(null);
    if (draft) commit(draft);
  };

  const add = (): void => {
    if (walls.length >= FREE_WALL_LIMITS.maxCount) return;
    const wall = defaultFreeWall(
      walls,
      innerW,
      innerD,
      interiorHeight,
      params.compartments.thickness
    );
    commit([...walls, wall]);
    setSelectedId(wall.id);
  };

  const update = (wall: FreeWall): void => commit(replace(walls, wall));
  const remove = (id: string): void => {
    commit(walls.filter((w) => w.id !== id));
    setSelectedId(null);
  };

  return (
    <section className="mt-3 flex flex-col gap-2 border-t border-stroke-subtle/40 pt-3">
      <SubHeader>{t('binDesigner.freeWalls.title')}</SubHeader>
      <Hint info={t('binDesigner.freeWalls.hintDetail')}>{t('binDesigner.freeWalls.hint')}</Hint>
      {wallsOutside(walls, innerW, innerD) > 0 && (
        <div className="flex flex-col items-start gap-1">
          <p role="status" className="text-label text-warning">
            {t('binDesigner.freeWalls.outside')}
          </p>
          <Button
            type="button"
            variant="ghost"
            onClick={() => commit(fitWallsInside(walls, innerW, innerD))}
            className="px-0 py-0 text-label font-medium text-accent hover:bg-transparent hover:text-accent/80"
          >
            {t('binDesigner.freeWalls.fitInside')}
          </Button>
        </div>
      )}

      {walls.length > 0 && (
        <svg
          role="img"
          aria-label={t('binDesigner.freeWalls.planLabel')}
          viewBox={`${String(-2)} ${String(-2)} ${String(innerW + 4)} ${String(innerD + 4)}`}
          width={innerW * scale}
          height={innerD * scale}
          className="touch-none self-center rounded border border-stroke-subtle/60 bg-surface-elevated"
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <rect
            x={0}
            y={0}
            width={innerW}
            height={innerD}
            className="fill-surface stroke-stroke-subtle"
            strokeWidth={0.6}
          />
          {shown.map((w) => {
            const active = w.id === selectedId;
            return (
              <g key={w.id}>
                <line
                  data-testid={`free-wall-${w.id}`}
                  x1={w.x0}
                  y1={innerD - w.y0}
                  x2={w.x1}
                  y2={innerD - w.y1}
                  strokeWidth={Math.max(w.thicknessMm, 1.5)}
                  strokeLinecap="round"
                  className={
                    active ? 'cursor-move stroke-accent' : 'cursor-move stroke-content-tertiary'
                  }
                  onPointerDown={(e) => onDown(e, w.id, 'body')}
                />
                {active &&
                  ENDS.map((part) => (
                    <circle
                      key={part}
                      data-testid={`free-wall-${w.id}-${part}`}
                      cx={part === 'start' ? w.x0 : w.x1}
                      cy={innerD - (part === 'start' ? w.y0 : w.y1)}
                      r={Math.max(2.5, 6 / scale)}
                      className="cursor-crosshair fill-surface stroke-accent"
                      strokeWidth={0.8}
                      onPointerDown={(e) => onDown(e, w.id, part)}
                    />
                  ))}
              </g>
            );
          })}
        </svg>
      )}

      {walls.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {walls.map((w, i) => (
            <Button
              key={w.id}
              type="button"
              size="sm"
              variant={w.id === selectedId ? 'secondary' : 'ghost'}
              onClick={() => setSelectedId(w.id === selectedId ? null : w.id)}
            >
              {t('binDesigner.freeWalls.wallN', { n: String(i + 1) })}
            </Button>
          ))}
        </div>
      )}

      {selected && (
        <WallFields
          wall={selected}
          innerW={innerW}
          innerD={innerD}
          interiorHeight={interiorHeight}
          onChange={update}
          onRemove={() => remove(selected.id)}
        />
      )}

      <Button
        type="button"
        variant="ghost"
        onClick={add}
        disabled={walls.length >= FREE_WALL_LIMITS.maxCount}
        className="self-start px-0 py-0 text-label font-medium text-accent hover:bg-transparent hover:text-accent/80"
      >
        {t('binDesigner.freeWalls.add')}
      </Button>
    </section>
  );
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

function WallFields({
  wall,
  innerW,
  innerD,
  interiorHeight,
  onChange,
  onRemove,
}: {
  readonly wall: FreeWall;
  readonly innerW: number;
  readonly innerD: number;
  readonly interiorHeight: number;
  readonly onChange: (wall: FreeWall) => void;
  readonly onRemove: () => void;
}) {
  const t = useTranslation();
  const length = round1(freeWallLength(wall));
  const angle = round1(freeWallAngleDeg(wall));
  const maxLength = round1(Math.hypot(innerW, innerD));
  const moveStart = (x0: number, y0: number): void => {
    const dx = x0 - wall.x0;
    const dy = y0 - wall.y0;
    onChange({ ...wall, x0, y0, x1: round1(wall.x1 + dx), y1: round1(wall.y1 + dy) });
  };
  const rows: {
    key: string;
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    set: (v: number) => void;
  }[] = [
    {
      key: 'x',
      label: t('binDesigner.freeWalls.startX'),
      value: wall.x0,
      min: 0,
      max: round1(innerW),
      step: 1,
      set: (v) => moveStart(v, wall.y0),
    },
    {
      key: 'y',
      label: t('binDesigner.freeWalls.startY'),
      value: wall.y0,
      min: 0,
      max: round1(innerD),
      step: 1,
      set: (v) => moveStart(wall.x0, v),
    },
    {
      key: 'len',
      label: t('binDesigner.freeWalls.length'),
      value: length,
      min: 1,
      max: maxLength,
      step: 1,
      set: (v) => onChange(withLengthAndAngle(wall, v, angle)),
    },
    {
      key: 'angle',
      label: t('binDesigner.freeWalls.angle'),
      value: angle,
      min: -180,
      max: 180,
      step: 15,
      set: (v) => onChange(withLengthAndAngle(wall, length, v)),
    },
    {
      key: 'h',
      label: t('binDesigner.freeWalls.height'),
      value: Math.min(wall.heightMm, round1(interiorHeight)),
      min: FREE_WALL_LIMITS.minHeightMm,
      max: round1(interiorHeight),
      step: 1,
      set: (v) => onChange({ ...wall, heightMm: v }),
    },
    {
      key: 't',
      label: t('binDesigner.freeWalls.thickness'),
      value: wall.thicknessMm,
      min: FREE_WALL_LIMITS.minThicknessMm,
      max: FREE_WALL_LIMITS.maxThicknessMm,
      step: 0.4,
      set: (v) => onChange({ ...wall, thicknessMm: v }),
    },
  ];
  const clampTo = (v: number, lo: number, hi: number): number =>
    round1(Math.min(hi, Math.max(lo, v)));
  return (
    <div className="flex flex-col gap-1.5 rounded border border-stroke-subtle/60 px-2 py-1.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-2">
          <span className="text-label text-content-tertiary">{r.label}</span>
          <Stepper
            value={r.value}
            onChange={(v) => r.set(clampTo(v, r.min, r.max))}
            onStep={(d) => r.set(clampTo(r.value + d * r.step, r.min, r.max))}
            min={r.min}
            max={r.max}
            step={r.step === 15 ? 1 : 0.1}
            size="md"
            aria-label={r.label}
          />
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        onClick={onRemove}
        className="self-start px-0 py-0 text-label font-medium text-content-tertiary hover:bg-transparent hover:text-content-secondary"
      >
        {t('binDesigner.freeWalls.remove')}
      </Button>
    </div>
  );
}
