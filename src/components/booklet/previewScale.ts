export interface UnscaledRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/**
 * Returns the effective CSS zoom factor applied to an element inside
 * `.booklet-pages` (ratio of viewport rect width to unscaled layout
 * `offsetWidth`). Elements with a CSS `transform` (rotated stains/artwork,
 * translated cover title, scaled map canvas) are skipped because their
 * bounding rect includes the transform rather than just zoom; we fall back
 * to the enclosing `.page` element instead.
 */
export function scaleOf(el: Element | null | undefined): number {
  if (!el) return 1;
  if (el instanceof HTMLElement && el.offsetWidth > 0 && getComputedStyle(el).transform === 'none') {
    const ratio = el.getBoundingClientRect().width / el.offsetWidth;
    if (Number.isFinite(ratio) && ratio > 0) return ratio;
  }
  const page = el.closest<HTMLElement>('.page');
  if (page && page.offsetWidth > 0) {
    const ratio = page.getBoundingClientRect().width / page.offsetWidth;
    if (Number.isFinite(ratio) && ratio > 0) return ratio;
  }
  return 1;
}

/**
 * Returns `el.getBoundingClientRect()` converted from scaled viewport px to
 * unscaled layout px (the coordinate space used by `missionLayout`, stored
 * overrides, and `useTextFlow`).
 */
export function unscaledRect(el: Element, scale = scaleOf(el)): UnscaledRect {
  const r = el.getBoundingClientRect();
  return {
    left: r.left / scale,
    top: r.top / scale,
    right: r.right / scale,
    bottom: r.bottom / scale,
    width: r.width / scale,
    height: r.height / scale,
  };
}
