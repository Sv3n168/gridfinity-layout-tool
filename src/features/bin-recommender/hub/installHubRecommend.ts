/**
 * Answers a host page's `pf:rpc` event with method `recommendSizes` and params
 * `{ labels, drawer }` by `pf:rpc-result` ({ id, result }). The recommender and
 * its model load on the first request, so the app's startup does not carry them.
 */

interface RpcRequest {
  readonly id: string;
  readonly method: string;
  readonly params: unknown;
}

function isRequest(v: unknown): v is RpcRequest {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === 'string' && typeof r.method === 'string';
}

let installed = false;

export function installHubRecommend(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('pf:rpc', (event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (!isRequest(detail) || detail.method !== 'recommendSizes') return;
    const reply = (result: unknown): void => {
      window.dispatchEvent(new CustomEvent('pf:rpc-result', { detail: { id: detail.id, result } }));
    };
    import('./hubRecommend')
      .then(({ recommendSizes }) => recommendSizes(detail.params))
      .then(reply, () => reply(null));
  });
}
