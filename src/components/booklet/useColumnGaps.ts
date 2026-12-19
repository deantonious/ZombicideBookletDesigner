import { useLayoutEffect, useState, type RefObject } from 'react';
import { scaleOf, unscaledRect } from './previewScale';

export interface ColumnGaps {
  left: number;
  right: number;
  /** The left column's real TEXT right edge - its own box's right edge
   * minus its own padding-right (`.page .column`'s 10px, see print.css) -
   * in the SAME coordinate space as mapOffsetX (a marginLeft on
   * `.map-and-legend`, inside `.mission-map-section`'s content box). See
   * textRightOf's computation below. Measured (via getComputedStyle) rather
   * than hardcoded 10px so this stays correct if that CSS padding value
   * ever changes. */
  columnTextRightOfLeft: number;
  /** The right column's real TEXT left edge - its own box's left edge plus
   * its own padding-left - same coordinate space and rationale as
   * columnTextRightOfLeft above. */
  columnTextLeftOfRight: number;
}

/**
 * Measures how much unused vertical space sits below each mission text
 * column's actual content, plus each column's real TEXT edge (right edge of
 * the left column, left edge of the right column) - feeds
 * missionLayout.ts's `mapOffsetYMin`, the upward drag room the map(+legend)
 * block may be pulled into. There is no more opportunistic legend-docking
 * decision keyed on these gaps (the legend is always attached to a map edge
 * now, see missionLayout.ts's header comment) - they purely bound how far
 * the block can travel upward into genuinely-empty column space.
 *
 * `.column` is a flex item stretched by its sibling (`.mission-columns` uses
 * the default align-items: stretch - see print.css), so a column with less
 * text than its sibling still gets a box as tall as the taller one; the gap
 * is the blank space between where that column's own content actually ends
 * and the shared stretched box's bottom edge. There's no overflow to read
 * (nothing scrolls), so this is measured directly from the last rendered
 * child's own bottom edge, not from any element's box size - an empty
 * column (nothing rendered at all, e.g. no special rules) falls back to its
 * own top edge as "content ends here" (the whole box height is the gap).
 *
 * Unlike useAvailableMapSectionHeight, a plain ResizeObserver on the row
 * isn't sufficient here: the row's own box height only changes when the
 * *taller* column's content changes (that's what determines the stretched
 * height) - shrinking the *shorter* column's content moves its last child up
 * within an unchanged-size box, which no ResizeObserver on any element
 * fires for. Re-measuring after every render (not just on a dependency
 * list) is what actually catches that case reliably, since the mission text
 * that feeds these columns only ever changes via a React re-render here
 * (there's no direct DOM mutation path) - the ResizeObserver is kept as a
 * fallback for reflows a render alone wouldn't cause (font swap, page-size/
 * window resize).
 */
export function useColumnGaps(
  columnsRef: RefObject<HTMLDivElement | null>,
  mapSectionRef: RefObject<HTMLDivElement | null>,
): ColumnGaps | null {
  const [gaps, setGaps] = useState<ColumnGaps | null>(null);

  function measure() {
    const columns = columnsRef.current;
    const mapSection = mapSectionRef.current;
    if (!columns || !mapSection) return;
    const [left, right] = Array.from(columns.children) as HTMLElement[];
    if (!left || !right) return;
    const s = scaleOf(columns);
    const origin = originOf(mapSection, s);
    const next: ColumnGaps = {
      left: gapBelow(left, s),
      right: gapBelow(right, s),
      columnTextRightOfLeft: textRightOf(left, origin, s),
      columnTextLeftOfRight: textLeftOf(right, origin, s),
    };
    setGaps((prev) =>
      prev &&
      prev.left === next.left &&
      prev.right === next.right &&
      prev.columnTextRightOfLeft === next.columnTextRightOfLeft &&
      prev.columnTextLeftOfRight === next.columnTextLeftOfRight
        ? prev
        : next,
    );
  }

  // Runs after every commit (no dependency array) - see header comment for
  // why a ResizeObserver alone would miss a shrinking-shorter-column edit.
  useLayoutEffect(() => {
    measure();
  });

  // Separate, stable-deps effect for reflows a React re-render wouldn't
  // itself cause (window/page-size resize, web font finishing a swap).
  useLayoutEffect(() => {
    const columns = columnsRef.current;
    if (!columns) return;
    const observer = new ResizeObserver(measure);
    observer.observe(columns);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnsRef, mapSectionRef]);

  return gaps;
}

// A legend is never rendered as a column's own child any more (it's always
// attached to a map edge inside .mission-map-section) - the old skip-the-
// injected-.token-legend-child guard that lived here existed only to avoid
// an infinite place/measure/un-place oscillation from that docking mode.
// Don't reintroduce an in-column legend render without re-adding an
// equivalent guard, or that oscillation comes back.
function gapBelow(column: HTMLElement, scale: number): number {
  const columnBox = column.getBoundingClientRect();
  const children = Array.from(column.children) as HTMLElement[];
  const lastContent = children.length > 0 ? children[children.length - 1] : null;
  const contentBottom = lastContent ? lastContent.getBoundingClientRect().bottom : columnBox.top;
  return Math.max(0, Math.round((columnBox.bottom - contentBottom) / scale));
}

// mapOffsetX is a marginLeft on `.map-and-legend`, inside
// `.mission-map-section`'s content box - so both text edges have to be
// expressed relative to that same origin (the section's content-box left
// edge, i.e. past its own left padding) for them to be directly comparable
// to mapOffsetX/blockWidth, not viewport coordinates.
// getComputedStyle padding is in unscaled CSS px, so unscale rects first.
function originOf(mapSection: HTMLElement, scale: number): number {
  const paddingLeft = parseFloat(getComputedStyle(mapSection).paddingLeft) || 0;
  return unscaledRect(mapSection, scale).left + paddingLeft;
}

// A column's real TEXT right edge - its own box's right edge minus its own
// padding-right (`.page .column`'s 10px, see print.css) - not the raw box
// edge: the padding itself holds no text, so a block that only overlaps the
// padding overlaps no content (see missionLayout.ts's BlockObstacle for the
// bug this distinction fixes).
function textRightOf(column: HTMLElement, origin: number, scale: number): number {
  const paddingRight = parseFloat(getComputedStyle(column).paddingRight) || 0;
  return Math.round(unscaledRect(column, scale).right - paddingRight - origin);
}

// Mirror of textRightOf for the right column's LEFT text edge.
function textLeftOf(column: HTMLElement, origin: number, scale: number): number {
  const paddingLeft = parseFloat(getComputedStyle(column).paddingLeft) || 0;
  return Math.round(unscaledRect(column, scale).left + paddingLeft - origin);
}
