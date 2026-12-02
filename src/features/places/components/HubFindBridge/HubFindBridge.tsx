/**
 * Answers Find from a page that embeds the app (the PrintForge hub): a
 * `pf:find` window event ({ detail: { id, query } }) is answered with
 * `pf:find-results` ({ detail: { id, results } }) once the stored layouts are
 * indexed, and `pf:focus-bin` ({ detail: { layoutId, binId } }) opens the
 * planner on that bin. Renders nothing.
 */

import { useEffect, useState } from 'react';
import { appPathname } from '@/shared/utils/appBase';
import { dispatchSyntheticPopstate } from '@/shared/hooks/useDesignerRouting';
import type { BinId, LayoutId } from '@/core/types';
import { useFindBins } from '../../hooks/useFindBins';
import { useFocusBin } from '../../hooks/useFocusBin';

interface FindRequest {
  readonly id: string;
  readonly query: string;
}

export interface HubFindResult {
  readonly layoutId: string;
  readonly binId: string;
  readonly title: string;
  readonly path: readonly string[];
}

const MAX_RESULTS = 20;

function isFindRequest(v: unknown): v is FindRequest {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.query === 'string';
}

export function HubFindBridge() {
  const [request, setRequest] = useState<FindRequest | null>(null);
  const { results, indexing } = useFindBins(request?.query ?? '');
  const focusBin = useFocusBin();

  useEffect(() => {
    const onFind = (event: Event): void => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (isFindRequest(detail)) setRequest(detail);
    };
    const onFocus = (event: Event): void => {
      const detail = (event as CustomEvent<{ layoutId?: unknown; binId?: unknown }>).detail;
      if (typeof detail.layoutId !== 'string' || typeof detail.binId !== 'string') return;
      // The planner is where a focused bin can be seen.
      if (appPathname() !== '/' && !appPathname().startsWith('/l/')) {
        window.history.pushState(null, '', '/');
        dispatchSyntheticPopstate();
      }
      void focusBin(detail.layoutId as LayoutId, detail.binId as BinId);
    };
    window.addEventListener('pf:find', onFind);
    window.addEventListener('pf:focus-bin', onFocus);
    return () => {
      window.removeEventListener('pf:find', onFind);
      window.removeEventListener('pf:focus-bin', onFocus);
    };
  }, [focusBin]);

  useEffect(() => {
    if (!request || indexing) return;
    const answer: HubFindResult[] = results.slice(0, MAX_RESULTS).map((r) => ({
      layoutId: r.layoutId,
      binId: r.binId,
      title: r.title,
      path: r.path,
    }));
    window.dispatchEvent(
      new CustomEvent('pf:find-results', { detail: { id: request.id, results: answer } })
    );
  }, [request, results, indexing]);

  return null;
}
