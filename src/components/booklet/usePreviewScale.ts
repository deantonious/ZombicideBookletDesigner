import { useLayoutEffect, useState, type RefObject } from 'react';
import { PAGE_PX } from './missionLayout';
import type { PageSize } from '../../data/types';

/**
 * Computes the CSS `zoom` factor (`--preview-scale` on `.booklet-pages`) so
 * booklet pages fit inside `.app-main`'s horizontal content width without
 * horizontal scrolling. Always clamped to `<= 1` so desktop viewports render
 * at native 1:1 size. Floored to 4 decimal places so rounding never overshoots
 * by a fraction of a pixel and triggers a horizontal scrollbar.
 */
export function usePreviewScale(
  containerRef: RefObject<HTMLDivElement | null>,
  pageSize: PageSize,
  hasPages: boolean,
): number {
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const main = container?.closest<HTMLElement>('.app-main') ?? container?.parentElement;
    if (!container || !main) return;

    function compute() {
      if (!container || !main) return;
      const cs = getComputedStyle(main);
      const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      // clientWidth excludes the vertical scrollbar width.
      const available = main.clientWidth - padX;
      const page = container.querySelector<HTMLElement>('.page');
      const pageWidth = page && page.offsetWidth > 0 ? page.offsetWidth : PAGE_PX[pageSize].width;
      const raw = available > 0 && pageWidth > 0 ? Math.min(1, available / pageWidth) : 1;
      const next = Math.floor(raw * 10000) / 10000;
      setScale((prev) => (prev === next ? prev : next));
    }

    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(main);
    return () => observer.disconnect();
  }, [containerRef, pageSize, hasPages]);

  return scale;
}
