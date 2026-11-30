import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { resetAllStores } from '@/test/testUtils';
import { LaserCutButton } from './LaserCutButton';

const mocks = vi.hoisted(() => ({ deliverExport: vi.fn(() => Promise.resolve(true)) }));
vi.mock('@/shared/exportDestination/deliverExport', () => ({ deliverExport: mocks.deliverExport }));

beforeEach(() => {
  resetAllStores();
});

afterEach(() => {
  document.documentElement.removeAttribute('data-pf-hub');
  mocks.deliverExport.mockClear();
});

describe('LaserCutButton', () => {
  it('asks the hub to open its laser page when embedded', () => {
    document.documentElement.setAttribute('data-pf-hub', 'gridfinity');
    const seen: unknown[] = [];
    const listener = (e: Event): void => {
      seen.push((e as CustomEvent<unknown>).detail);
    };
    window.addEventListener('pf:hub-route', listener);
    render(<LaserCutButton />);
    fireEvent.click(screen.getByTestId('baseplate-laser'));
    window.removeEventListener('pf:hub-route', listener);
    expect(seen).toEqual([{ path: '/laser-grundplatte' }]);
    expect(mocks.deliverExport).not.toHaveBeenCalled();
  });

  it('downloads the plan as an SVG when standalone', async () => {
    render(<LaserCutButton />);
    fireEvent.click(screen.getByTestId('baseplate-laser'));
    await waitFor(() => expect(mocks.deliverExport).toHaveBeenCalledTimes(1), { timeout: 15_000 });
    const [blob, name] = mocks.deliverExport.mock.calls[0] as unknown as [Blob, string];
    expect(name).toMatch(/-laser\.svg$/);
    expect(await blob.text()).toContain('<path');
  });
});
