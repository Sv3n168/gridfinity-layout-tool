import { STAGING_ID } from '@/core/constants';
import type { Bin, Layout } from '@/core/types';
import type { LabelText } from './planLabel';

/**
 * One label per named or filled bin of a layout. The bin's own label is the
 * main line and its contents the second; a bin with only contents gets them
 * as its main line. Bins read top-left to bottom-right, layer by layer, the
 * order a drawer is labelled in. Stashed bins are not in the drawer.
 */
export function labelsFromLayout(layout: Pick<Layout, 'bins' | 'layers'>): LabelText[] {
  const layerOrder = new Map(layout.layers.map((l, i) => [l.id, i]));
  const placed = layout.bins.filter((b) => b.layerId !== STAGING_ID);
  const order = (b: Bin): [number, number, number] => [
    layerOrder.get(b.layerId) ?? 0,
    -(b.y + b.depth),
    b.x,
  ];
  placed.sort((a, b) => {
    const oa = order(a);
    const ob = order(b);
    return oa[0] - ob[0] || oa[1] - ob[1] || oa[2] - ob[2];
  });
  const out: LabelText[] = [];
  for (const bin of placed) {
    const label = bin.label.trim();
    const items = (bin.items ?? []).map((i) => i.name.trim()).filter((n) => n !== '');
    const contents = items.join(', ');
    if (label !== '') out.push({ name: label, detail: contents });
    else if (contents !== '') out.push({ name: contents, detail: '' });
  }
  return out;
}
