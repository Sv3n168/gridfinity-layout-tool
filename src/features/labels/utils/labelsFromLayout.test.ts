import { describe, expect, it } from 'vitest';
import { STAGING_ID } from '@/core/constants';
import type { Bin, Layout } from '@/core/types';
import { labelsFromLayout } from './labelsFromLayout';

const bin = (over: Record<string, unknown>): Bin =>
  ({
    id: 'b',
    layerId: 'l0',
    x: 0,
    y: 0,
    width: 1,
    depth: 1,
    height: 3,
    category: 'c',
    label: '',
    notes: '',
    ...over,
  }) as unknown as Bin;

const layout = (bins: Bin[]): Pick<Layout, 'bins' | 'layers'> =>
  ({
    bins,
    layers: [
      { id: 'l0', name: 'Unten', height: 3 },
      { id: 'l1', name: 'Oben', height: 3 },
    ],
  }) as Pick<Layout, 'bins' | 'layers'>;

describe('labelsFromLayout', () => {
  it('uses the bin label with its contents as second line', () => {
    const items = [
      { id: '1', name: 'M3 Schrauben' },
      { id: '2', name: 'M4 Muttern' },
    ];
    expect(labelsFromLayout(layout([bin({ label: 'Schrauben', items })]))).toEqual([
      { name: 'Schrauben', detail: 'M3 Schrauben, M4 Muttern' },
    ]);
  });

  it('falls back to the contents and skips empty and stashed bins', () => {
    const out = labelsFromLayout(
      layout([
        bin({ id: 'a', items: [{ id: '1', name: 'Bits' }] }),
        bin({ id: 'b' }),
        bin({ id: 'c', label: 'Ablage', layerId: STAGING_ID }),
      ])
    );
    expect(out).toEqual([{ name: 'Bits', detail: '' }]);
  });

  it('reads top-left first, bottom layer before the top one', () => {
    const out = labelsFromLayout(
      layout([
        bin({ id: 'oben', label: 'Oberes Fach', layerId: 'l1', y: 5 }),
        bin({ id: 'rechts', label: 'Rechts', x: 3, y: 2 }),
        bin({ id: 'links', label: 'Links', x: 0, y: 2 }),
        bin({ id: 'vorn', label: 'Vorn', x: 0, y: 0 }),
      ])
    );
    expect(out.map((l) => l.name)).toEqual(['Links', 'Rechts', 'Vorn', 'Oberes Fach']);
  });
});
