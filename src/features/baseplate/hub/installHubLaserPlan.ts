/**
 * Answers a host page's `pf:rpc` with method `baseplateLaserPlan` by
 * `pf:rpc-result` ({ id, result }), the plan loading on the first request;
 * `layoutBinsForLaser` the same way with the layout's bin sizes.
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

export function installHubLaserPlan(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('pf:rpc', (event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (!isRequest(detail)) return;
    if (detail.method !== 'baseplateLaserPlan' && detail.method !== 'layoutBinsForLaser') return;
    const reply = (result: unknown): void => {
      window.dispatchEvent(new CustomEvent('pf:rpc-result', { detail: { id: detail.id, result } }));
    };
    if (detail.method === 'layoutBinsForLaser') {
      import('./hubLayoutBins')
        .then(({ layoutBinsForLaser }) => layoutBinsForLaser())
        .then(reply, () => reply(null));
      return;
    }
    import('./hubLaserPlan')
      .then(({ laserPlanForLayout }) => laserPlanForLayout(detail.params))
      .then(reply, () => reply(null));
  });
}
