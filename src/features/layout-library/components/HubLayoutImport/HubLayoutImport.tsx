/**
 * Imports a layout file handed over by a host page (the PrintForge drawer
 * assistant) and opens it, the way the layout manager's import does but
 * without the dialog. Renders nothing.
 */

import { useCallback } from 'react';
import { importLayoutResult } from '@/core/storage';
import { isOk } from '@/core/result';
import { layoutId } from '@/core/types';
import { useToastStore } from '@/core/store';
import { useTranslation } from '@/i18n';
import { useLayoutSwitcher } from '@/shared/hooks';
import { useHubFiles } from '@/shared/hub/hubInbox';

export function HubLayoutImport() {
  const t = useTranslation();
  const { importLayoutFromJSON, switchLayout } = useLayoutSwitcher();

  const handleFile = useCallback(
    (file: File) => {
      void file.text().then(async (text) => {
        const parsed = importLayoutResult(text);
        if (!isOk(parsed)) {
          useToastStore.getState().addToast(t('toast.layoutImportFailed'), 'error');
          return;
        }
        const created = await importLayoutFromJSON(parsed.value);
        if (isOk(created)) await switchLayout(layoutId(created.value));
      });
    },
    [importLayoutFromJSON, switchLayout, t]
  );

  useHubFiles('layout', handleFile);
  return null;
}
