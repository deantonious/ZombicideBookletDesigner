import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** Defaults used before the first real measurement (px, scale 1). */
export const FALLBACK_ITEM_W = 70;
export const FALLBACK_ITEM_H = 63;
export const FALLBACK_STRIP = 30;
/** Border (2px x 2 sides) and `.token-legend-grid` padding (4px x 2 sides),
 * per axis - keep in sync with print.css. */
export const LEGEND_BORDER = 4;
export const LEGEND_GRID_PADDING = 8;
export const LEGEND_GAP = 3;
export const LEGEND_MIN_SCALE = 0.4;
export const LEGEND_MAX_SCALE = 1.25;

export interface LegendGridFit {
  columns: number;
  scale: number;
}

/**
 * Picks the column count (and the uniform item scale) that lets `n` items of
 * natural size itemW x itemH fill an innerW x innerH area as large as
 * possible. For each column count c the scale is limited by whichever axis
 * binds; the best c has the largest scale, ties broken by fewest empty cells
 * (least wasted area), then fewer columns. Scale is clamped to [0.4, 1.25].
 */
export function fitLegendGrid(
  n: number,
  itemW: number,
  itemH: number,
  innerW: number,
  innerH: number,
  gap: number = LEGEND_GAP,
): LegendGridFit {
  const count = Math.max(1, Math.floor(n));
  let best: { columns: number; s: number; waste: number } | null = null;
  for (let c = 1; c <= count; c++) {
    const rows = Math.ceil(count / c);
    const s = Math.min(
      innerW / (c * itemW + (c - 1) * gap),
      innerH / (rows * itemH + (rows - 1) * gap),
    );
    const waste = c * rows - count;
    if (
      !best ||
      s > best.s + 1e-9 ||
      (Math.abs(s - best.s) <= 1e-9 && waste < best.waste)
    ) {
      best = { columns: c, s, waste };
    }
  }
  const raw = best && Number.isFinite(best.s) ? best.s : LEGEND_MIN_SCALE;
  return {
    columns: best ? best.columns : 1,
    scale: Math.min(LEGEND_MAX_SCALE, Math.max(LEGEND_MIN_SCALE, raw)),
  };
}

/**
 * Measures the natural (scale 1) size of a legend item, from a hidden probe
 * that TokenLegendBox renders only when it has an explicit size. The probe
 * pins `--legend-item-scale: 1`, so what it reports never depends on the
 * scale this fit then chooses - no feedback loop. Also measures the strip's
 * thickness. Same approach as useMeasuredLegendAlong: a post-commit
 * layout effect plus a ResizeObserver, with a de-duplicating setState so an
 * unchanged measurement never re-renders.
 */
export function useLegendItemSize(
  enabled: boolean,
  isSide: boolean,
  probeRef: RefObject<HTMLDivElement | null>,
  stripRef: RefObject<HTMLDivElement | null>,
): { itemW: number; itemH: number; strip: number } {
  const [m, setM] = useState({
    itemW: FALLBACK_ITEM_W,
    itemH: FALLBACK_ITEM_H,
    strip: FALLBACK_STRIP,
  });
  const last = useRef(m);

  function measure() {
    if (!enabled) return;
    const probe = probeRef.current;
    if (!probe) return;
    let w = 0;
    let h = 0;
    for (const child of Array.from(probe.children) as HTMLElement[]) {
      w = Math.max(w, child.offsetWidth);
      h = Math.max(h, child.offsetHeight);
    }
    const strip = stripRef.current;
    const stripT = strip ? (isSide ? strip.offsetWidth : strip.offsetHeight) : 0;
    const next = {
      itemW: w || FALLBACK_ITEM_W,
      itemH: h || FALLBACK_ITEM_H,
      strip: stripT || FALLBACK_STRIP,
    };
    const prev = last.current;
    if (next.itemW === prev.itemW && next.itemH === prev.itemH && next.strip === prev.strip) return;
    last.current = next;
    setM(next);
  }

  useLayoutEffect(() => {
    measure();
  });

  useLayoutEffect(() => {
    const probe = probeRef.current;
    if (!enabled || !probe) return;
    const observer = new ResizeObserver(measure);
    for (const child of Array.from(probe.children)) observer.observe(child);
    // Web fonts swap in after first paint and change label wrapping.
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, isSide, probeRef]);

  return m;
}
