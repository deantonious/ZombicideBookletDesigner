import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { TokenLegendBox } from './TokenLegendBox';
import type { PlacedToken } from '../../data/types';

/**
 * Measures the REAL rendered height a 'top' legend would need at a given
 * column width, instead of estimating it (horizontalLegendSize) - see
 * missionLayout.ts's legendColumnGapSide, which gates a real, visible
 * placement decision on this number fitting a real, measured column gap
 * (useColumnGaps). Two real DOM measurements compared against each other
 * can't disagree; a DOM measurement compared against a formula's guess can
 * (and did: the same mission, at the same 302px column width, wrapped its
 * special-rules text differently in two different browsers/font-rendering
 * environments, producing real gaps of 173px and 189px for otherwise
 * identical content - no fixed per-row/chrome constant can predict that,
 * since it depends on exactly how many lines each specific label wraps to
 * in the viewer's actual browser).
 *
 * Renders an invisible (but laid out - `visibility: hidden`, not
 * `display: none`) clone of the exact same TokenLegendBox at the exact
 * same width the real one would use, purely to read its real height back
 * via getBoundingClientRect. `position: fixed` keeps it out of any layout
 * flow regardless of where this ends up mounted in the tree; `.no-print`
 * is redundant with `visibility: hidden` (an invisible element can't print
 * either way) but added anyway to match this codebase's convention of
 * explicitly tagging every piece of non-content chrome.
 *
 * Re-measures after every render (no dependency array, same reasoning as
 * useColumnGaps: the thing driving a change here - mission.map.tokens - only
 * ever changes via a React re-render, there's no separate DOM-mutation path
 * to also listen for) plus once more after document.fonts.ready, since a
 * legend measured before the real font has finished loading/swapping in
 * would under- or over-count how many lines a label wraps to.
 */
export function useLegendHeightProbe(
  tokens: PlacedToken[],
  columnWidth: number | null,
): { probe: ReactNode; height: number | null } {
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  function measure() {
    const el = ref.current?.firstElementChild as HTMLElement | null;
    const next = el ? Math.round(el.getBoundingClientRect().height) : null;
    setHeight((prev) => (prev === next ? prev : next));
  }

  useLayoutEffect(() => {
    measure();
  });

  useLayoutEffect(() => {
    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) measure();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (tokens.length === 0 || columnWidth == null) {
    return { probe: null, height: null };
  }

  const probe = (
    <div
      ref={ref}
      className="no-print"
      style={{ position: 'fixed', top: -9999, left: -9999, visibility: 'hidden', pointerEvents: 'none' }}
    >
      <TokenLegendBox tokens={tokens} position="top" mapHeight={0} widthOverride={columnWidth} />
    </div>
  );

  return { probe, height };
}
