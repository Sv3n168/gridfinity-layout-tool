import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FreeWallsSection } from './FreeWallsSection';
import { useDesignerStore } from '@/features/bin-designer/store';
import { DEFAULT_BIN_PARAMS } from '@/features/bin-designer/constants';
import { resetAllStores } from '@/test/testUtils';

const walls = () => useDesignerStore.getState().params.freeWalls;

describe('FreeWallsSection', () => {
  beforeEach(() => {
    resetAllStores();
    useDesignerStore.setState(() => ({ params: { ...DEFAULT_BIN_PARAMS, width: 2, depth: 1 } }));
  });

  it('adds a wall across the longer side and opens its fields', () => {
    render(<FreeWallsSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Add wall' }));
    const [wall] = walls() ?? [];
    expect(wall).toBeDefined();
    expect(wall.x0).toBe(wall.x1);
    expect(wall.y0).toBe(0);
    expect(screen.getByRole('img', { name: 'Top view of the free walls' })).toBeInTheDocument();
    expect(screen.getAllByLabelText('Length (mm)').length).toBeGreaterThan(0);
  });

  it('deletes the selected wall', () => {
    render(<FreeWallsSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Add wall' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete wall' }));
    expect(walls()).toBeUndefined();
  });

  it('stays out of slotted bins, whose interior is removable dividers', () => {
    useDesignerStore.setState(() => ({ params: { ...DEFAULT_BIN_PARAMS, style: 'slotted' } }));
    const { container } = render(<FreeWallsSection />);
    expect(container).toBeEmptyDOMElement();
  });
});
