import { describe, expect, it, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { resetAllStores } from '@/test/testUtils';
import { usePlacesFindResults } from './usePlacesFindResults';

describe('usePlacesFindResults', () => {
  beforeEach(() => {
    resetAllStores();
  });

  it('gives the palette a renderer on the layout planner', () => {
    const { result } = renderHook(() => usePlacesFindResults(true));
    expect(typeof result.current).toBe('function');
  });

  it('gives the palette nothing off the layout planner', () => {
    const { result } = renderHook(() => usePlacesFindResults(false));
    expect(result.current).toBeUndefined();
  });
});
