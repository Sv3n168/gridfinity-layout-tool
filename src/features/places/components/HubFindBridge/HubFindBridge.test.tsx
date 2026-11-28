import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render } from '@testing-library/react';
import { binId, layoutId } from '@/core/types';

const focusBin = vi.fn().mockResolvedValue(undefined);
let findState = { results: [] as unknown[], indexing: false };

vi.mock('../../hooks/useFindBins', () => ({ useFindBins: () => findState }));
vi.mock('../../hooks/useFocusBin', () => ({ useFocusBin: () => focusBin }));

import { HubFindBridge } from './HubFindBridge';

describe('HubFindBridge', () => {
  beforeEach(() => {
    focusBin.mockClear();
    findState = { results: [], indexing: false };
  });

  it('answers a find request with the matching bins', () => {
    findState = {
      indexing: false,
      results: [
        {
          key: 'k',
          layoutId: layoutId('l1'),
          binId: binId('b1'),
          title: 'M3 nuts',
          path: ['Shop', 'Drawer', 'Layer 1'],
        },
      ],
    };
    const answers: unknown[] = [];
    const listener = (e: Event) => answers.push((e as CustomEvent).detail);
    window.addEventListener('pf:find-results', listener);
    render(<HubFindBridge />);
    act(() => {
      window.dispatchEvent(new CustomEvent('pf:find', { detail: { id: 'q1', query: 'm3' } }));
    });
    window.removeEventListener('pf:find-results', listener);
    expect(answers).toEqual([
      {
        id: 'q1',
        results: [
          { layoutId: 'l1', binId: 'b1', title: 'M3 nuts', path: ['Shop', 'Drawer', 'Layer 1'] },
        ],
      },
    ]);
  });

  it('waits until the stored layouts are indexed', () => {
    findState = { indexing: true, results: [] };
    const listener = vi.fn();
    window.addEventListener('pf:find-results', listener);
    render(<HubFindBridge />);
    act(() => {
      window.dispatchEvent(new CustomEvent('pf:find', { detail: { id: 'q2', query: 'bits' } }));
    });
    window.removeEventListener('pf:find-results', listener);
    expect(listener).not.toHaveBeenCalled();
  });

  it('focuses the bin it is asked for', () => {
    render(<HubFindBridge />);
    act(() => {
      window.dispatchEvent(
        new CustomEvent('pf:focus-bin', { detail: { layoutId: 'l1', binId: 'b1' } })
      );
    });
    expect(focusBin).toHaveBeenCalledWith('l1', 'b1');
  });
});
