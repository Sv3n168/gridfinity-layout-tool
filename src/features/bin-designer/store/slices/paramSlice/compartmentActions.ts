/**
 * Compartment actions: grid resize, merge/split, per-compartment labels,
 * plate widths/icons, divider height, and divider overrides.
 */

import type { LabelPlateIconId } from '@/shared/constants/labelPlates';
import { TEXT_MAX_LENGTH } from '@/features/bin-designer/types/text';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import { DEFAULT_CUTOUT_COLOR } from '@/features/bin-designer/constants/defaults';
import {
  DEFAULT_COMPARTMENT_COLOR_SCOPE,
  MAX_COMPARTMENT_FLOOR_RAISE_MM,
} from '@/features/bin-designer/types/compartments';
import type {
  CompartmentColorScope,
  DividerOverride,
  FreeWall,
} from '@/features/bin-designer/types/compartments';
import { isErr } from '@/core/result';
import { getFeatureStatus } from '@/shared/constraints';
import {
  carryCompartmentTextsByPosition,
  isRectangularSelection,
  mergeCells,
  splitCompartment,
} from '@/features/bin-designer/utils/compartments';
import { validateCompartmentSizes } from '@/features/bin-designer/utils/validation';
import { pushHistoryEntry } from '@/features/bin-designer/store/helpers';
import { migrateFreeWalls } from '@/features/bin-designer/utils/freeWalls';
import type { Set, Get } from './types';

/** Undefined once every slot is null, so the field drops out of persisted JSON. */
function withSlot<T>(
  prev: readonly (T | null)[],
  index: number,
  value: T | null
): (T | null)[] | undefined {
  const next = prev.slice();
  while (next.length <= index) next.push(null);
  next[index] = value;
  while (next.length > 0 && next[next.length - 1] === null) next.pop();
  return next.length > 0 ? next : undefined;
}

export function createCompartmentActions(set: Set, get: Get) {
  return {
    // Compartment actions
    setCompartmentGrid: (cols: number, rows: number): number => {
      const { params } = get();
      const result = validateCompartmentSizes(
        params.width,
        params.depth,
        params.wallThickness,
        cols,
        rows,
        params.compartments.thickness,
        params.gridUnitMm,
        params.gridUnitMmY
      );
      if (isErr(result)) return 0;

      // Best-effort carry of labels by position; the rest are counted so the
      // UI can warn instead of dropping them silently.
      const carried = carryCompartmentTextsByPosition(params.compartments, cols, rows);
      const hasCarried = carried.texts.some((text) => text.length > 0);

      set((state) => {
        pushHistoryEntry(state);
        const cells = Array.from({ length: rows * cols }, (_, i) => i);
        // Divider overrides key on adjacencies the fresh uniform grid no longer
        // has — drop them. Labels carry by position above where they fit.
        // Plate-width overrides drop too: the fresh grid's compartment sizes
        // invalidate the old choices, and auto re-fits per compartment.
        const {
          compartmentTexts: _t,
          labelPlateWidths: _w,
          labelIcons: _i,
          dividerOverrides: _o,
          compartmentColors: _c,
          compartmentColorScopes: _cs,
          ...keep
        } = state.params.compartments;
        state.params.compartments = {
          ...keep,
          cols,
          rows,
          cells,
          ...(hasCarried ? { compartmentTexts: carried.texts } : {}),
        };
      });
      return carried.droppedCount;
    },

    mergeCells: (cellIndices: readonly number[]) => {
      if (cellIndices.length < 2) return;
      const { params } = get();
      const { cols } = params.compartments;

      // Guard before the history entry so a non-rectangular selection (which the
      // canonical mergeCells rejects with null) stays a true no-op.
      if (!isRectangularSelection(cols, cellIndices)) return;

      set((state) => {
        pushHistoryEntry(state);
        state.params.compartments =
          mergeCells(state.params.compartments, cellIndices) ?? state.params.compartments;
      });
    },

    splitCompartment: (compartmentId: number) => {
      const { params } = get();
      // Splitting produces individual cells -- validate full grid is viable
      const result = validateCompartmentSizes(
        params.width,
        params.depth,
        params.wallThickness,
        params.compartments.cols,
        params.compartments.rows,
        params.compartments.thickness,
        params.gridUnitMm,
        params.gridUnitMmY
      );
      if (isErr(result)) return;

      set((state) => {
        pushHistoryEntry(state);
        state.params.compartments = splitCompartment(state.params.compartments, compartmentId);
      });
    },

    resetCompartments: () => {
      set((state) => {
        pushHistoryEntry(state);
        state.params.compartments = { ...DEFAULT_BIN_PARAMS.compartments };
      });
    },

    setCompartmentText: (compartmentId: number, text: string) => {
      const { params } = get();
      const clamped = text.slice(0, TEXT_MAX_LENGTH);
      const prev = params.compartments.compartmentTexts ?? [];
      // No-op guard: the input commits on both idle and blur (see
      // CompartmentTextInput), so an idle-flushed value followed by a blur must
      // not push a second, identical history entry / regeneration.
      if ((prev[compartmentId] ?? '') === clamped) return;

      // A caption is only ever printed by a label tab (`labelTabPlan` returns
      // nothing while `label.enabled` is false), so writing one with tabs off
      // stored text that could never become geometry — the Bento dock's label
      // field looked broken for exactly this reason. Enabling comes in the SAME
      // history entry: two writes would cost two undos to get back. Never turn
      // it on where the constraint engine has ruled label tabs out (slotted,
      // spacer) — that would be a state the panel refuses to show.
      const turnTabsOn =
        clamped !== '' && !params.label.enabled && getFeatureStatus(params, 'label').available;

      set((state) => {
        pushHistoryEntry(state);
        const next = prev.slice();
        while (next.length <= compartmentId) next.push('');
        next[compartmentId] = clamped;
        while (next.length > 0 && next[next.length - 1] === '') next.pop();
        state.params.compartments = {
          ...state.params.compartments,
          ...(next.length > 0 ? { compartmentTexts: next } : { compartmentTexts: undefined }),
        };
        if (turnTabsOn) state.params.label = { ...state.params.label, enabled: true };
      });
    },

    clearLabelText: (scope: 'compartment' | 'row') => {
      const { params } = get();
      const isRow = scope === 'row';
      if (
        isRow ? (params.label.rowTexts ?? []).length === 0 : !params.compartments.compartmentTexts
      )
        return;

      // One entry for the whole clear, so a single undo brings every caption
      // back — clearing row by row would bury the list under N history steps.
      set((state) => {
        pushHistoryEntry(state);
        if (isRow) {
          const { rowTexts: _drop, ...label } = state.params.label;
          state.params.label = label;
        } else {
          state.params.compartments = {
            ...state.params.compartments,
            compartmentTexts: undefined,
          };
        }
      });
    },

    setCompartmentPlateWidth: (compartmentId: number, widthU: number | null) => {
      const { params } = get();
      const prev = params.compartments.labelPlateWidths ?? [];
      // No-op guard: an unchanged value must not push a history entry or
      // regeneration. A padded explicit null and an absent slot are the same
      // auto state, so compare through the ?? null lens.
      if ((prev[compartmentId] ?? null) === widthU) return;

      set((state) => {
        pushHistoryEntry(state);
        const next = prev.slice();
        while (next.length <= compartmentId) next.push(null);
        next[compartmentId] = widthU;
        while (next.length > 0 && next[next.length - 1] === null) next.pop();
        state.params.compartments = {
          ...state.params.compartments,
          // Reset to undefined when every entry is auto — dropped from
          // persisted JSON on stringify (same convention as compartmentTexts).
          labelPlateWidths: next.length > 0 ? next : undefined,
        };
      });
    },

    setCompartmentPlateIcon: (compartmentId: number, icon: LabelPlateIconId | null) => {
      const { params } = get();
      const prev = params.compartments.labelIcons ?? [];
      // No-op guard mirrors setCompartmentPlateWidth: unchanged values must
      // not push history or trigger regeneration.
      if ((prev[compartmentId] ?? null) === icon) return;

      set((state) => {
        pushHistoryEntry(state, { affectsGeometry: false });
        const next = prev.slice();
        while (next.length <= compartmentId) next.push(null);
        next[compartmentId] = icon;
        while (next.length > 0 && next[next.length - 1] === null) next.pop();
        state.params.compartments = {
          ...state.params.compartments,
          // Reset to undefined when no compartment carries an icon — dropped
          // from persisted JSON on stringify (same convention as
          // compartmentTexts).
          labelIcons: next.length > 0 ? next : undefined,
        };
      });
    },

    setCompartmentColor: (compartmentId: number, color: string | null) => {
      const { params } = get();
      const prev = params.compartments.compartmentColors ?? [];
      if ((prev[compartmentId] ?? null) === color) return;

      set((state) => {
        // `affectsGeometry: false` like the plate icon: the colour is resolved
        // per triangle at paint time (`resolveCompartmentTriColor`), so the mesh
        // is unchanged and re-running the generator would be pure waste.
        pushHistoryEntry(state, { affectsGeometry: false });
        state.params.compartments = {
          ...state.params.compartments,
          compartmentColors: withSlot(prev, compartmentId, color),
        };
      });
    },

    setCompartmentFloorRaise: (compartmentId: number, raiseMm: number | null) => {
      const { params } = get();
      const prev = params.compartments.floorRaises ?? [];
      const value =
        raiseMm === null || !Number.isFinite(raiseMm) || raiseMm <= 0
          ? null
          : Math.min(MAX_COMPARTMENT_FLOOR_RAISE_MM, raiseMm);
      if ((prev[compartmentId] ?? null) === value) return;

      set((state) => {
        pushHistoryEntry(state);
        const next = prev.slice();
        while (next.length <= compartmentId) next.push(null);
        next[compartmentId] = value;
        while (next.length > 0 && next[next.length - 1] === null) next.pop();
        state.params.compartments = {
          ...state.params.compartments,
          floorRaises: next.length > 0 ? next : undefined,
        };
      });
    },

    setCompartmentColorScope: (compartmentId: number, scope: CompartmentColorScope) => {
      const { params } = get();
      const prev = params.compartments.compartmentColorScopes ?? [];
      const colors = params.compartments.compartmentColors ?? [];
      // Picking a surface is how the inspector turns a compartment's colour on.
      const uncoloured = (colors[compartmentId] ?? null) === null;
      if (!uncoloured && (prev[compartmentId] ?? DEFAULT_COMPARTMENT_COLOR_SCOPE) === scope) return;

      set((state) => {
        pushHistoryEntry(state, { affectsGeometry: false });
        state.params.compartments = {
          ...state.params.compartments,
          // The default is stored as absent, so a scope set back to it collapses
          // the array away rather than pinning a value every design would carry.
          compartmentColorScopes: withSlot(
            prev,
            compartmentId,
            scope === DEFAULT_COMPARTMENT_COLOR_SCOPE ? null : scope
          ),
          ...(uncoloured && {
            compartmentColors: withSlot(colors, compartmentId, DEFAULT_CUTOUT_COLOR),
          }),
        };
      });
    },

    setCompartmentDividerHeight: (height: number | 'auto') => {
      const { params } = get();
      const prev = params.compartments.dividerHeight;
      // No-op guard: the stepper fires on every tick; an unchanged value must
      // not push a history entry. Treat undefined and 'auto' as the same state.
      const prevIsAuto = prev === undefined || prev === 'auto';
      if (height === 'auto' ? prevIsAuto : prev === height) return;

      set((state) => {
        pushHistoryEntry(state);
        if (height === 'auto') {
          // Omit the field entirely so persisted JSON stays tidy and the bin
          // shares the full-height cache bucket / cut-path geometry.
          const { dividerHeight: _drop, ...rest } = state.params.compartments;
          state.params.compartments = rest;
        } else {
          state.params.compartments = { ...state.params.compartments, dividerHeight: height };
        }
      });
    },

    setDividerOverride: (
      compartmentA: number,
      compartmentB: number,
      offsetStart: number,
      offsetEnd: number,
      rakeDeg = 0
    ) => {
      // Enforce canonical pair ordering: the validator + worker lookup all
      // assume compartmentA < compartmentB, and silently allowing unordered
      // pairs at the store would let two storage representations of the
      // same divider exist as separate entries.
      const [a, b] =
        compartmentA < compartmentB ? [compartmentA, compartmentB] : [compartmentB, compartmentA];
      const { params } = get();
      const prev = params.compartments.dividerOverrides ?? [];
      const existing = prev.find((o) => o.compartmentA === a && o.compartmentB === b);
      // No-op guard: dragging an endpoint to its current position fires this
      // action; an unchanged value would otherwise push a history entry per
      // pointer move and bloat the undo stack.
      if (
        existing &&
        existing.offsetStart === offsetStart &&
        existing.offsetEnd === offsetEnd &&
        (existing.rakeDeg ?? 0) === rakeDeg
      ) {
        return;
      }
      set((state) => {
        pushHistoryEntry(state);
        const next = prev.filter((o) => !(o.compartmentA === a && o.compartmentB === b));
        // Treat a neutral override as "remove" so the storage stays tidy and the
        // empty array can be omitted from persisted JSON.
        const heightMm = existing?.heightMm;
        if (offsetStart !== 0 || offsetEnd !== 0 || rakeDeg !== 0 || heightMm !== undefined) {
          next.push({
            compartmentA: a,
            compartmentB: b,
            offsetStart,
            offsetEnd,
            ...(rakeDeg !== 0 ? { rakeDeg } : {}),
            ...(heightMm !== undefined ? { heightMm } : {}),
          });
        }
        state.params.compartments = {
          ...state.params.compartments,
          ...(next.length > 0 ? { dividerOverrides: next } : { dividerOverrides: undefined }),
        };
      });
    },

    removeDividerOverride: (compartmentA: number, compartmentB: number) => {
      const [a, b] =
        compartmentA < compartmentB ? [compartmentA, compartmentB] : [compartmentB, compartmentA];
      const { params } = get();
      const prev = params.compartments.dividerOverrides ?? [];
      const existing = prev.find((o) => o.compartmentA === a && o.compartmentB === b);
      if (!existing) return;
      // Resetting the tilt keeps a divider's own height, which is a separate control.
      const keptHeight = existing.heightMm;
      if (
        keptHeight !== undefined &&
        existing.offsetStart === 0 &&
        existing.offsetEnd === 0 &&
        (existing.rakeDeg ?? 0) === 0
      ) {
        return;
      }
      const next = prev.flatMap((o): DividerOverride[] => {
        if (o !== existing) return [o];
        if (keptHeight === undefined) return [];
        return [
          { compartmentA: a, compartmentB: b, offsetStart: 0, offsetEnd: 0, heightMm: keptHeight },
        ];
      });
      set((state) => {
        pushHistoryEntry(state);
        state.params.compartments = {
          ...state.params.compartments,
          ...(next.length > 0 ? { dividerOverrides: next } : { dividerOverrides: undefined }),
        };
      });
    },

    // Whole-array write in one history entry. Applying a lean across an axis
    // touches every divider on it, and a rack is one decision: undoing it a
    // divider at a time is not what anybody means by undo.
    setDividerOverrides: (overrides: readonly DividerOverride[]) => {
      const kept = overrides.filter(
        (o) =>
          o.offsetStart !== 0 ||
          o.offsetEnd !== 0 ||
          (o.rakeDeg ?? 0) !== 0 ||
          o.heightMm !== undefined
      );
      const prev = get().params.compartments.dividerOverrides ?? [];
      if (JSON.stringify(prev) === JSON.stringify(kept)) return;
      set((state) => {
        pushHistoryEntry(state);
        state.params.compartments = {
          ...state.params.compartments,
          ...(kept.length > 0 ? { dividerOverrides: kept } : { dividerOverrides: undefined }),
        };
      });
    },

    // One history entry for a multi-selection: setting three dividers to the
    // same height is one decision. `undefined` returns them to the bin height.
    setDividerHeights: (
      pairs: readonly { readonly a: number; readonly b: number }[],
      heightMm: number | undefined
    ) => {
      const prev = get().params.compartments.dividerOverrides ?? [];
      const byKey = new Map(prev.map((o) => [`${o.compartmentA}|${o.compartmentB}`, o]));
      for (const pair of pairs) {
        const [a, b] = pair.a < pair.b ? [pair.a, pair.b] : [pair.b, pair.a];
        const key = `${a}|${b}`;
        const base = byKey.get(key) ?? {
          compartmentA: a,
          compartmentB: b,
          offsetStart: 0,
          offsetEnd: 0,
        };
        const { heightMm: _old, ...rest } = base;
        const updated: DividerOverride = heightMm === undefined ? rest : { ...rest, heightMm };
        const neutral =
          updated.offsetStart === 0 &&
          updated.offsetEnd === 0 &&
          (updated.rakeDeg ?? 0) === 0 &&
          updated.heightMm === undefined;
        if (neutral) byKey.delete(key);
        else byKey.set(key, updated);
      }
      const next = [...byKey.values()];
      if (JSON.stringify(prev) === JSON.stringify(next)) return;
      set((state) => {
        pushHistoryEntry(state);
        state.params.compartments = {
          ...state.params.compartments,
          ...(next.length > 0 ? { dividerOverrides: next } : { dividerOverrides: undefined }),
        };
      });
    },

    setFreeWalls: (walls: readonly FreeWall[]) => {
      // The same normalisation as on load, so a dragged or typed value never exceeds the server's bounds.
      const next = migrateFreeWalls(walls);
      const prev = get().params.freeWalls;
      if (JSON.stringify(prev ?? []) === JSON.stringify(next ?? [])) return;
      set((state) => {
        pushHistoryEntry(state);
        state.params.freeWalls = next;
      });
    },

    clearDividerOverrides: () => {
      const { params } = get();
      if (!params.compartments.dividerOverrides?.length) return;
      set((state) => {
        pushHistoryEntry(state);
        const { dividerOverrides: _drop, ...rest } = state.params.compartments;
        // Straightening every divider keeps the heights, a separate control.
        const heights = (_drop ?? []).flatMap((o): DividerOverride[] =>
          o.heightMm === undefined
            ? []
            : [
                {
                  compartmentA: o.compartmentA,
                  compartmentB: o.compartmentB,
                  offsetStart: 0,
                  offsetEnd: 0,
                  heightMm: o.heightMm,
                },
              ]
        );
        state.params.compartments =
          heights.length > 0 ? { ...rest, dividerOverrides: heights } : rest;
      });
    },
  };
}
