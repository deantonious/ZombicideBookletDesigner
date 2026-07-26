import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { PageSize } from '../../data/types';

// `main`'s own padding (see `.page main` in print.css: 120px top + 40px
// bottom) - not part of `.mission-columns`' own box, so it has to be
// subtracted separately from the page's total client height.
const MAIN_VERTICAL_PADDING = 160;

/**
 * Measures how much vertical space is left below the mission text columns
 * for the map/legend/diagram block - the solver (missionLayout.ts) needs
 * this as its `availableHeight` input but is itself a pure module with no
 * DOM access, so the measuring happens here instead.
 *
 * Loop-safe: `.page`'s own height is CSS-fixed per `data-page-size`
 * (doesn't depend on anything rendered inside it), and `.mission-columns`'
 * height depends only on its own text content at `main`'s fixed width -
 * never on the map block the solver goes on to size below it - so there's
 * no feedback loop between this measurement and the layout it feeds.
 *
 * Returns null before the first measurement (the caller falls back to a
 * generous constant for that one pre-paint pass); print uses the same live
 * DOM, so the solved values are already applied by the time it fires.
 */
export function useAvailableMapSectionHeight(
  pageRef: RefObject<HTMLDivElement | null>,
  columnsRef: RefObject<HTMLDivElement | null>,
  pageSize: PageSize,
): number | null {
  const [height, setHeight] = useState<number | null>(null);
  const lastMeasured = useRef<number | null>(null);

  useLayoutEffect(() => {
    const page = pageRef.current;
    const columns = columnsRef.current;
    if (!page || !columns) return;

    function measure() {
      if (!page || !columns) return;
      const available = page.clientHeight - MAIN_VERTICAL_PADDING - columns.offsetHeight;
      if (available === lastMeasured.current) return; // skip a redundant setState
      lastMeasured.current = available;
      setHeight(available);
    }

    measure();
    // .mission-columns' height changes with mission text edits (objectives/
    // rules growing or shrinking) - a plain effect only re-measures on
    // React's own re-renders, which text-only DOM edits inside a
    // contentEditable-free form wouldn't otherwise trigger here.
    const observer = new ResizeObserver(measure);
    observer.observe(columns);
    return () => observer.disconnect();
    // pageSize is re-measured explicitly on change: switching A4<->Zombicide
    // changes .page's own CSS-fixed height, which the ResizeObserver above
    // (watching only .mission-columns) would otherwise not notice unless the
    // width change happened to also reflow the text columns.
  }, [pageRef, columnsRef, pageSize]);

  return height;
}
