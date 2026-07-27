import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * ResizeObserver-based measurement of a ref'd element's content box - used
 * by MapEditor to fit the fixed-resolution Fabric canvas to whatever space
 * the modal's canvas row actually has (see MAP_CANVAS_SIZE/EDITOR_ZOOM in
 * useFabricCanvas.ts). Returns null before the first measurement; the
 * caller falls back to a sensible default for that one pre-paint render,
 * same idiom as useAvailableMapSectionHeight in the booklet layout code.
 */
export function useContainerSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } | null {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const lastMeasured = useRef<{ width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    function measure() {
      if (!el) return;
      const next = { width: el.clientWidth, height: el.clientHeight };
      const prev = lastMeasured.current;
      if (prev && prev.width === next.width && prev.height === next.height) return;
      lastMeasured.current = next;
      setSize(next);
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}
