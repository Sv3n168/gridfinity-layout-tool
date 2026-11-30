import { useState } from 'react';
import { Button } from '@/design-system';
import { useTranslation } from '@/i18n';
import { deliverExport } from '@/shared/exportDestination/deliverExport';

/** Inside the PrintForge hub the laser page lives there; standalone, the plan downloads as SVG. */
const fileBase = (name: string): string =>
  name
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'baseplate';

const inHub = (): boolean =>
  typeof document !== 'undefined' && document.documentElement.hasAttribute('data-pf-hub');

export function LaserCutButton({ compact = false }: { readonly compact?: boolean }) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const run = async (): Promise<void> => {
    if (inHub()) {
      window.dispatchEvent(
        new CustomEvent('pf:hub-route', { detail: { path: '/laser-grundplatte' } })
      );
      return;
    }
    setBusy(true);
    try {
      const [{ laserPlanForLayout }, { laserPlanSvg }] = await Promise.all([
        import('../../hub/hubLaserPlan'),
        import('../../utils/laserSvg'),
      ]);
      const plan = laserPlanForLayout({});
      const blob = new Blob([laserPlanSvg(plan)], { type: 'image/svg+xml' });
      await deliverExport(blob, `${fileBase(plan.name)}-laser.svg`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => void run()}
      disabled={busy}
      className="flex h-8 items-center gap-1.5 px-2 text-sm font-normal text-content-secondary hover:text-content"
      title={t('baseplate.laser.title')}
      aria-label={t('baseplate.laser.button')}
      data-testid="baseplate-laser"
    >
      <svg
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M12 3v7m0 0l-3 3m3-3l3 3M4 21h16M7 17h10"
        />
      </svg>
      {!compact && <span className="hidden lg:inline">{t('baseplate.laser.button')}</span>}
    </Button>
  );
}
