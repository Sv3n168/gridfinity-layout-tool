import { useLayoutStore } from '@/core/store/layout';
import { useSettingsStore } from '@/core/store/settings';
import { useToastStore } from '@/core/store/toast';
import { isOk } from '@/core/result';
import { designId } from '@/core/types';
import type { Bin, BinId, Layout } from '@/core/types';
import type { useTranslation } from '@/i18n';
import { loadDesign } from '@/features/bin-designer';
import type { SavedDesign } from '@/features/bin-designer';
// Deep import (not the barrel): only this lazy chunk needs it outside the designer.
import { paramsForBin } from '@/features/bin-designer/utils/paramsForBin';
import { deliverExport } from '@/shared/exportDestination/deliverExport';
import { bridgeManager } from '@/shared/generation/bridge';
import { FORMAT_MIME_TYPES } from '@/shared/generation/exportUtils';
import { withSocketNozzle } from '@/shared/generation/socketNozzle';
import { packageFilesAsZip } from '@/shared/generation/zipExport';
import type { ZipBinaryFile } from '@/shared/generation/zipExport';
import type { PrintSettings } from '@/shared/printSettings';
import { baseNameOf, combinedFiles, meshStl, splitFiles } from './layoutExportFiles';
import { planLayoutBinExport } from './planLayoutBinExport';
import type { LayoutBinExportPlan } from './planLayoutBinExport';

const UNSAVED_DESIGN = designId('unsaved-layout-bin');

const running = new Set<BinId>();
/** The bridge has one export slot and rejects whatever holds it when a second export starts. */
let queue: Promise<void> = Promise.resolve();

function plainDesign(bin: Bin, layout: Layout): SavedDesign {
  return {
    id: UNSAVED_DESIGN,
    name: bin.label,
    params: paramsForBin(bin, layout),
    thumbnail: null,
    createdAt: '',
    updatedAt: '',
    exportFileNameConfig: null,
  };
}

async function designFor(bin: Bin, layout: Layout): Promise<SavedDesign | null> {
  if (bin.linkedDesignId === undefined) return plainDesign(bin, layout);
  const loaded = await loadDesign(bin.linkedDesignId);
  return isOk(loaded) ? loaded.value : null;
}

async function buildFiles(
  plan: LayoutBinExportPlan,
  printSettings: PrintSettings
): Promise<ZipBinaryFile[] | null> {
  const mesh = plan.meshExportable.at(0);
  if (mesh) {
    const data = await meshStl(mesh);
    return data && [{ path: mesh.path, data }];
  }
  const item = plan.itemExportable.at(0);
  const body = plan.exportable.at(0);
  if (!item && !body) return null;

  const bridge = await bridgeManager.acquire();
  try {
    if (item) return [{ path: item.path, data: (await bridge.exportItem(item.item, 'stl')).data }];
    if (!body) return null;
    if (body.split) {
      return (await splitFiles(bridge, body, body.split, 'stl', printSettings, 'stl')).files;
    }
    const params = withSocketNozzle(body.params, printSettings.nozzleSizeMm);
    if (body.companions.length > 0) {
      return await combinedFiles(
        await bridge.exportCombined(params, 'stl'),
        'stl',
        body.path,
        params
      );
    }
    return [{ path: body.path, data: (await bridge.exportBin(params, 'stl')).data }];
  } finally {
    bridgeManager.release();
  }
}

/** Resolves to the delivered file's name, or null when nothing could be exported. */
async function run(bin: Bin, layout: Layout, printSettings: PrintSettings): Promise<string | null> {
  const design = await designFor(bin, layout);
  if (!design) return null;
  const plan = planLayoutBinExport({
    bins: [{ ...bin, linkedDesignId: design.id }],
    loaded: [{ id: design.id, design }],
    format: 'stl',
    fileNameConfig: { style: 'descriptive', customName: '', format: 'stl' },
    printSettings,
    drawer: layout.drawer,
    baseplate: layout.baseplateParams,
    printBed: {
      widthMm: layout.printBedSize,
      depthMm: layout.printBedDepth ?? layout.printBedSize,
    },
    magnetAnchor: layout.magnetAnchor,
    lowProfileBase: layout.lowProfileBase,
  });
  const files = await buildFiles(plan, printSettings);
  if (!files || files.length === 0) return null;

  const path = [...plan.exportable, ...plan.meshExportable, ...plan.itemExportable][0].path;
  const single = files.length === 1;
  const fileName = `${baseNameOf(path)}.${single ? 'stl' : 'zip'}`;
  const blob = single
    ? new Blob([files[0].data], { type: FORMAT_MIME_TYPES.stl })
    : packageFilesAsZip(files.map((f) => ({ ...f, path: f.path.replace(/^bins\//, '') })));
  // PrintForge files a tool's downloads in its library; this one is wanted on disk too.
  window.dispatchEvent(new CustomEvent('pf:download', { detail: { name: fileName } }));
  return (await deliverExport(blob, fileName)) ? fileName : null;
}

/**
 * Download one layout bin as the layout prints it: a single STL, or a ZIP of
 * STLs when it has companion parts or must be split for the bed. A bin without
 * a design exports as a plain bin of its size; nothing is saved.
 */
export async function exportBinStl(
  binId: BinId,
  t: ReturnType<typeof useTranslation>
): Promise<void> {
  const layout = useLayoutStore.getState().layout;
  const bin = layout.bins.find((b) => b.id === binId);
  if (!bin || running.has(binId)) return;
  const printSettings = useSettingsStore.getState().settings.printSettings;
  const addToast = useToastStore.getState().addToast;
  const key = `bin-stl-${binId}`;

  running.add(binId);
  addToast({ key, type: 'info', message: t('mobile.binMenu.preparingStl'), duration: 0 });
  const job = queue.then(() => run(bin, layout, printSettings)).catch(() => null);
  queue = job.then(() => undefined);
  const fileName = await job;
  running.delete(binId);
  if (fileName === null) {
    addToast({ key, type: 'error', message: t('designLinking.toast.exportFailed') });
  } else {
    addToast({
      key,
      type: 'success',
      message: t('designLinking.toast.exported', { name: fileName }),
      duration: 3000,
    });
  }
}
