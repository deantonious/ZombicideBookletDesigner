import { useLayoutEffect, useState, type RefObject } from 'react';

export interface ColumnGaps {
  left: number;
  right: number;
  columnWidth: number;
}

/**
 * Measures how much unused vertical space sits below each mission text
 * column's actual content, plus each column's own content-box width - feeds
 * missionLayout.ts's opportunistic "slot a 'top' legend into a column's
 * leftover space" placement (see solveMissionLayout's legendColumnGapSide).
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
export function useColumnGaps(columnsRef: RefObject<HTMLDivElement | null>): ColumnGaps | null {
  const [gaps, setGaps] = useState<ColumnGaps | null>(null);

  function measure() {
    const columns = columnsRef.current;
    if (!columns) return;
    const [left, right] = Array.from(columns.children) as HTMLElement[];
    if (!left || !right) return;
    const next: ColumnGaps = { left: gapBelow(left), right: gapBelow(right), columnWidth: contentWidth(left) };
    setGaps((prev) =>
      prev && prev.left === next.left && prev.right === next.right && prev.columnWidth === next.columnWidth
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
  }, [columnsRef]);

  return gaps;
}

// Skips over an injected `.token-legend` child (see MissionPage - a column
// that's hosting a column-gap-placed legend renders it as that column's own
// last child) rather than trusting lastElementChild blindly: once placed,
// the legend is position:absolute and anchors flush to the column's own
// bottom edge, so treating IT as "content" would measure the gap as ~0 next
// render, un-place the legend, see the gap open back up again, re-place it,
// and so on forever. Measuring only the real mission-text content keeps the
// gap calculation independent of whatever currently occupies the column.
function gapBelow(column: HTMLElement): number {
  const columnBox = column.getBoundingClientRect();
  const children = Array.from(column.children) as HTMLElement[];
  let lastContent: HTMLElement | null = null;
  for (let i = children.length - 1; i >= 0; i--) {
    if (!children[i].classList.contains('token-legend')) {
      lastContent = children[i];
      break;
    }
  }
  const contentBottom = lastContent ? lastContent.getBoundingClientRect().bottom : columnBox.top;
  return Math.max(0, Math.round(columnBox.bottom - contentBottom));
}

function contentWidth(column: HTMLElement): number {
  const style = getComputedStyle(column);
  const paddingLeft = parseFloat(style.paddingLeft) || 0;
  const paddingRight = parseFloat(style.paddingRight) || 0;
  return Math.round(column.clientWidth - paddingLeft - paddingRight);
}
