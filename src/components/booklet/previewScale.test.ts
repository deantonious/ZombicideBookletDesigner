import { afterEach, describe, expect, it, vi } from 'vitest';
import { scaleOf, unscaledRect } from './previewScale';

function makeEl({
  offsetWidth,
  rect,
  transform = 'none',
  page = null,
}: {
  offsetWidth: number;
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  transform?: string;
  page?: Element | null;
}): HTMLElement {
  return {
    offsetWidth,
    getBoundingClientRect: () => rect,
    closest: (selector: string) => (selector === '.page' ? page : null),
    __transform: transform,
  } as unknown as HTMLElement;
}

// Make `instanceof HTMLElement` pass for our minimal stub objects in node env.
const origHTMLElement = globalThis.HTMLElement;
const origGetComputedStyle = globalThis.getComputedStyle;

describe('previewScale', () => {
  afterEach(() => {
    globalThis.HTMLElement = origHTMLElement;
    globalThis.getComputedStyle = origGetComputedStyle;
    vi.restoreAllMocks();
  });

  function installStubs() {
    globalThis.HTMLElement = class StubHTMLElement {} as unknown as typeof HTMLElement;
    globalThis.getComputedStyle = ((el: unknown) => ({
      transform: (el as { __transform?: string }).__transform ?? 'none',
    })) as typeof getComputedStyle;
  }

  function asHtmlEl(opts: Parameters<typeof makeEl>[0]): HTMLElement {
    const stub = Object.create(globalThis.HTMLElement.prototype);
    return Object.assign(stub, makeEl(opts));
  }

  it('returns 1 for null/undefined', () => {
    expect(scaleOf(null)).toBe(1);
    expect(scaleOf(undefined)).toBe(1);
  });

  it('returns 1 when unzoomed', () => {
    installStubs();
    const el = asHtmlEl({
      offsetWidth: 794,
      rect: { left: 100, top: 20, right: 894, bottom: 1143, width: 794, height: 1123 },
    });
    expect(scaleOf(el)).toBeCloseTo(1, 5);
  });

  it('computes scale when zoomed to 0.45', () => {
    installStubs();
    const el = asHtmlEl({
      offsetWidth: 800,
      rect: { left: 8, top: 56, right: 368, bottom: 561, width: 360, height: 505 },
    });
    expect(scaleOf(el)).toBeCloseTo(0.45, 5);
  });

  it('skips transformed elements and falls back to enclosing .page', () => {
    installStubs();
    const page = asHtmlEl({
      offsetWidth: 800,
      rect: { left: 8, top: 56, right: 368, bottom: 561, width: 360, height: 505 },
    });
    const rotated = asHtmlEl({
      offsetWidth: 60,
      // Rotated 45deg makes rect wider than 60 * 0.45.
      rect: { left: 40, top: 80, right: 78, bottom: 118, width: 38, height: 38 },
      transform: 'matrix(0.707, 0.707, -0.707, 0.707, -18, -18)',
      page,
    });
    expect(scaleOf(rotated)).toBeCloseTo(0.45, 5);
  });

  it('falls back to 1 when offsetWidth is 0 and no .page exists', () => {
    installStubs();
    const el = asHtmlEl({
      offsetWidth: 0,
      rect: { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
    });
    expect(scaleOf(el)).toBe(1);
  });

  it('converts rect coordinates in unscaledRect', () => {
    installStubs();
    const el = asHtmlEl({
      offsetWidth: 800,
      rect: { left: 9, top: 45, right: 369, bottom: 495, width: 360, height: 450 },
    });
    expect(unscaledRect(el)).toEqual({
      left: 20,
      top: 100,
      right: 820,
      bottom: 1100,
      width: 800,
      height: 1000,
    });
  });
});
