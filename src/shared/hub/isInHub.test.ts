// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { isInHub } from './isInHub';

describe('isInHub', () => {
  afterEach(() => document.documentElement.removeAttribute('data-pf-hub'));

  it('is false standalone', () => {
    expect(isInHub()).toBe(false);
  });

  it('is true once the bridge marks the page', () => {
    document.documentElement.setAttribute('data-pf-hub', 'gridfinity');
    expect(isInHub()).toBe(true);
  });
});
