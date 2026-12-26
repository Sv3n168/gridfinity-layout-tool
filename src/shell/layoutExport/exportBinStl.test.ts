import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unzipSync } from 'fflate';
import { binId, designId, gridUnits, heightUnits, mm } from '@/core/types';
import type { Bin } from '@/core/types';
import { err, ok, storageNotFound } from '@/core/result';
import { useLayoutStore, useToastStore } from '@/core/store';
import { createTestBin, createTestLayout, resetAllStores } from '@/test/testUtils';
import { loadDesign } from '@/features/bin-designer';
import type { BinParams, SavedDesign } from '@/features/bin-designer';
import type * as BinDesigner from '@/features/bin-designer';
import { DEFAULT_BIN_PARAMS } from '@/shared/constants/bin';
import { bridgeManager } from '@/shared/generation/bridge';
import type * as Bridge from '@/shared/generation/bridge';
import { triggerDownload } from '@/shared/generation/exportUtils';
import type * as ExportUtils from '@/shared/generation/exportUtils';
import { exportBinStl } from './exportBinStl';

vi.mock('@/features/bin-designer', async (importOriginal) => ({
  ...(await importOriginal<typeof BinDesigner>()),
  loadDesign: vi.fn(),
}));
vi.mock('@/shared/generation/bridge', async (importOriginal) => ({
  ...(await importOriginal<typeof Bridge>()),
  bridgeManager: { acquire: vi.fn(), release: vi.fn() },
}));
vi.mock('@/shared/generation/exportUtils', async (importOriginal) => ({
  ...(await importOriginal<typeof ExportUtils>()),
  triggerDownload: vi.fn(),
}));

const D1 = designId('design-1');
const t = (key: string): string => key;
const data = (byte = 1): ArrayBuffer => new Uint8Array([byte]).buffer;

function design(params: Partial<BinParams> = {}): SavedDesign {
  return {
    id: D1,
    name: 'Box',
    params: { ...DEFAULT_BIN_PARAMS, ...params },
    thumbnail: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    exportFileNameConfig: null,
  };
}

describe('exportBinStl', () => {
  const exportBin = vi.fn();
  const exportCombined = vi.fn();
  const exportSplitBin = vi.fn();

  beforeEach(() => {
    resetAllStores();
    vi.clearAllMocks();
    exportBin.mockReset().mockResolvedValue({ data: data() });
    exportCombined.mockReset().mockResolvedValue({
      pieces: [
        { data: data(1), label: 'bin' },
        { data: data(2), label: 'dividers' },
      ],
      format: 'stl',
    });
    exportSplitBin.mockReset().mockResolvedValue({
      pieces: [
        { data: data(1), label: 'A1' },
        { data: data(2), label: 'B1' },
      ],
    });
    vi.mocked(bridgeManager.acquire).mockResolvedValue({
      exportBin,
      exportCombined,
      exportSplitBin,
    } as unknown as Awaited<ReturnType<typeof bridgeManager.acquire>>);
  });

  function place(...bins: Bin[]): void {
    useLayoutStore.setState({ layout: { ...createTestLayout(), printBedSize: mm(256), bins } });
  }

  function lastDownload(): { blob: Blob; name: string } {
    const call = vi.mocked(triggerDownload).mock.lastCall;
    if (!call) throw new Error('nothing was downloaded');
    return { blob: call[0], name: call[1] };
  }

  const toastTypes = (): string[] => useToastStore.getState().toasts.map((x) => x.type);

  it('exports a bin without a design as a plain bin of its size', async () => {
    const bin = createTestBin({
      width: gridUnits(2),
      depth: gridUnits(1),
      height: heightUnits(4),
      label: 'Schrauben',
    });
    place(bin);
    const before = useLayoutStore.getState().layout;
    const announced = vi.fn();
    window.addEventListener('pf:download', (e) => announced((e as CustomEvent).detail), {
      once: true,
    });

    await exportBinStl(bin.id, t);

    expect(exportBin.mock.calls[0][0]).toMatchObject({ width: 2, depth: 1, height: 4 });
    expect(lastDownload().name).toMatch(/^Schrauben_2x1x4.*\.stl$/);
    expect(announced).toHaveBeenCalledWith({ name: lastDownload().name });
    expect(loadDesign).not.toHaveBeenCalled();
    expect(useLayoutStore.getState().layout).toBe(before);
    expect(toastTypes()).toEqual(['success']);
    expect(bridgeManager.release).toHaveBeenCalledTimes(1);
  });

  it('exports the linked design with the layout applied', async () => {
    vi.mocked(loadDesign).mockResolvedValue(ok(design({ width: 1, depth: 1 })));
    const bin = createTestBin({ linkedDesignId: D1 });
    place(bin);
    useLayoutStore.setState((s) => ({ layout: { ...s.layout, lowProfileBase: true } }));

    await exportBinStl(bin.id, t);

    expect(exportBin.mock.calls[0][0].base.lowProfile).toBe(true);
    expect(lastDownload().name).toMatch(/^Box_1x1.*\.stl$/);
  });

  it('packs companion parts into a ZIP', async () => {
    vi.mocked(loadDesign).mockResolvedValue(
      ok(
        design({
          width: 2,
          depth: 2,
          style: 'slotted',
          slotConfig: {
            ...DEFAULT_BIN_PARAMS.slotConfig,
            x: { ...DEFAULT_BIN_PARAMS.slotConfig.x, enabled: true },
          },
        })
      )
    );
    const bin = createTestBin({ linkedDesignId: D1 });
    place(bin);

    await exportBinStl(bin.id, t);

    const { blob, name } = lastDownload();
    expect(name).toMatch(/\.zip$/);
    const files = Object.keys(unzipSync(new Uint8Array(await blob.arrayBuffer())));
    expect(files).toHaveLength(2);
    expect(files.some((f) => f.endsWith('_dividers.stl'))).toBe(true);
    expect(files.every((f) => !f.includes('/'))).toBe(true);
  });

  it('splits a bin larger than the bed into a ZIP', async () => {
    const bin = createTestBin({ width: gridUnits(8), depth: gridUnits(1) });
    place(bin);

    await exportBinStl(bin.id, t);

    expect(exportSplitBin).toHaveBeenCalledTimes(1);
    const { blob, name } = lastDownload();
    expect(name).toMatch(/\.zip$/);
    expect(Object.keys(unzipSync(new Uint8Array(await blob.arrayBuffer())))).toHaveLength(2);
  });

  it('reports a linked design that cannot be loaded instead of exporting a plain bin', async () => {
    vi.mocked(loadDesign).mockResolvedValue(err(storageNotFound('design-1')));
    const bin = createTestBin({ linkedDesignId: D1 });
    place(bin);

    await exportBinStl(bin.id, t);

    expect(triggerDownload).not.toHaveBeenCalled();
    expect(toastTypes()).toEqual(['error']);
  });

  it('releases the engine after a failure and keeps later exports working', async () => {
    const bin = createTestBin();
    place(bin);
    exportBin.mockRejectedValueOnce(new Error('boom'));

    await exportBinStl(bin.id, t);
    expect(toastTypes()).toEqual(['error']);
    expect(bridgeManager.release).toHaveBeenCalledTimes(1);

    await exportBinStl(bin.id, t);
    expect(triggerDownload).toHaveBeenCalledTimes(1);
  });

  it('runs exports one after another and ignores a repeat of a running bin', async () => {
    const a = createTestBin();
    const b = createTestBin({ id: binId('bin-b'), x: gridUnits(3) });
    place(a, b);
    let active = 0;
    let peak = 0;
    exportBin.mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return { data: data() };
    });

    await Promise.all([exportBinStl(a.id, t), exportBinStl(a.id, t), exportBinStl(b.id, t)]);

    expect(exportBin).toHaveBeenCalledTimes(2);
    expect(peak).toBe(1);
  });
});
