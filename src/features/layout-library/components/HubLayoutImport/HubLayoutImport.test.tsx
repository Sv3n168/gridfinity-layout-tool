import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { ok } from '@/core/result';

const importLayoutFromJSON = vi.fn();
const switchLayout = vi.fn();
let handler: ((file: File) => void) | null = null;

vi.mock('@/shared/hooks', () => ({
  useLayoutSwitcher: () => ({ importLayoutFromJSON, switchLayout }),
}));
vi.mock('@/shared/hub/hubInbox', () => ({
  useHubFiles: (_kind: string, onFile: (file: File) => void) => {
    handler = onFile;
  },
}));

import { HubLayoutImport } from './HubLayoutImport';

const LAYOUT = {
  version: '1.0',
  name: 'Werkbank',
  drawer: { width: 3, depth: 2, height: 6 },
  printBedSize: 256,
  gridUnitMm: 42,
  heightUnitMm: 7,
  categories: [{ id: 'c', name: 'Allgemein', color: '#3b82f6' }],
  layers: [{ id: 'l', name: 'Ebene 1', height: 6 }],
  bins: [
    {
      id: 'b',
      layerId: 'l',
      x: 0,
      y: 0,
      width: 1,
      depth: 1,
      height: 3,
      category: 'c',
      label: 'Bits',
      notes: '',
    },
  ],
};

describe('HubLayoutImport', () => {
  beforeEach(() => {
    importLayoutFromJSON.mockReset().mockResolvedValue(ok('layout-1'));
    switchLayout.mockReset().mockResolvedValue(ok(undefined));
    handler = null;
  });

  it('imports a handed-over layout file and opens it', async () => {
    render(<HubLayoutImport />);
    handler?.(new File([JSON.stringify(LAYOUT)], 'werkbank.json'));
    await waitFor(() => expect(switchLayout).toHaveBeenCalledWith('layout-1'));
    expect(importLayoutFromJSON.mock.calls[0]?.[0]).toMatchObject({ name: 'Werkbank' });
  });

  it('opens nothing for a file that is not a layout', async () => {
    render(<HubLayoutImport />);
    handler?.(new File(['{"nope":1}'], 'x.json'));
    await new Promise((r) => setTimeout(r, 20));
    expect(importLayoutFromJSON).not.toHaveBeenCalled();
  });
});
