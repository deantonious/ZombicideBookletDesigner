import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { unscaledRect } from './previewScale';

/**
 * Measures the legend's REAL rendered extent along the map edge it's
 * attached to (height for a left/right legend, width for a top/bottom one)
 * - feeds missionLayout.ts's `LayoutInput.measuredLegendAlong`, which is
 * used ONLY to clamp `legendAlongOffsetMax` (see that field's own doc
 * comment for why: the solver's hand-tuned size estimates deliberately
 * over-budget for SIZING purposes, which makes them wrong for this one
 * clamp - a real legend routinely renders smaller than its estimate, and
 * clamping the along-axis drag against the estimate stopped it well short
 * of the map's own bottom/right edge, a real reported bug).
 *
 * Mirrors useColumnGaps' measuring approach: a post-commit `useLayoutEffect`
 * with no dependency array (so it re-measures after every render, catching
 * layout changes a render alone causes) plus a `ResizeObserver` on the
 * stable `.mission-map-section` parent as a fallback for reflows a render
 * wouldn't itself cause (font swap, window/page-size resize) - and the same
 * de-duplicating `setState` guard, so an unchanged measurement never
 * triggers a re-render (which would otherwise needlessly re-run this same
 * effect).
 *
 * Returns null before the first measurement (or when there's no
 * `.token-legend` to measure - no legend, or not yet mounted) - the solver
 * falls back to its own conservative estimate for that one render.
 */
export function useMeasuredLegendAlong(
  mapSectionRef: RefObject<HTMLDivElement | null>,
  isSide: boolean,
): number | null {
  const [along, setAlong] = useState<number | null>(null);
  const lastMeasured = useRef<number | null>(null);

  function measure() {
    const section = mapSectionRef.current;
    const legend = section?.querySelector<HTMLElement>('.map-and-legend > .token-legend') ?? null;
    const r = legend ? unscaledRect(legend) : null;
    const next = r ? Math.round(isSide ? r.height : r.width) : null;
    if (next === lastMeasured.current) return; // skip a redundant setState
    lastMeasured.current = next;
    setAlong(next);
  }

  // Runs after every commit (no dependency array) - the legend's own size
  // changes with the mission's token list, resize/drag overrides, and
  // legendPosition, all of which flow through a normal React re-render.
  useLayoutEffect(() => {
    measure();
  });

  // Separate, stable-deps effect for reflows a React re-render wouldn't
  // itself cause (font swap, window/page-size resize) - observes the
  // stable `.mission-map-section` container (never unmounts when the
  // legend's own position/side changes) rather than the legend element
  // itself, matching useAvailableMapSectionHeight's pattern of observing a
  // stable parent and re-reading a child's rect.
  useLayoutEffect(() => {
    const section = mapSectionRef.current;
    if (!section) return;
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapSectionRef, isSide]);

  return along;
}
