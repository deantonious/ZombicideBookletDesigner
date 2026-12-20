import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const STORAGE_KEY = 'zc-sidebar-width';
export const DEFAULT_SIDEBAR_WIDTH = 440;
export const MIN_SIDEBAR_WIDTH = 320;
const MAX_SIDEBAR_PX = 720;
const KEY_STEP = 16;

function maxWidth(): number {
  return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_PX, Math.floor(window.innerWidth / 2)));
}

function clampWidth(w: number): number {
  return Math.round(Math.min(maxWidth(), Math.max(MIN_SIDEBAR_WIDTH, w)));
}

function readWidth(): number {
  try {
    const n = Number(localStorage.getItem(STORAGE_KEY));
    if (Number.isFinite(n) && n > 0) return clampWidth(n);
  } catch {
    // storage unavailable - use the default
  }
  return DEFAULT_SIDEBAR_WIDTH;
}

function writeWidth(w: number) {
  try {
    if (w === DEFAULT_SIDEBAR_WIDTH) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, String(w));
  } catch {
    // storage unavailable - width just won't persist
  }
}

function applyWidth(w: number) {
  document.documentElement.style.setProperty('--sidebar-width', `${w}px`);
}

/**
 * Drag handle on the sidebar's right edge. The width lives in the
 * `--sidebar-width` CSS variable on <html> (the sidebar itself clamps it in
 * CSS too, so a shrinking window can't leave it oversized); during a drag the
 * variable is written directly (rAF-throttled) and React state only updates
 * on release, so the app tree doesn't re-render per pointer move.
 */
export function SidebarResizer({ label }: { label: string }) {
  const [width, setWidth] = useState(readWidth);
  const [dragging, setDragging] = useState(false);
  const pendingRef = useRef<number | null>(null);
  const rafRef = useRef(0);
  const latestRef = useRef(width);

  useLayoutEffect(() => {
    applyWidth(width);
  }, [width]);

  useEffect(() => {
    const onResize = () => setWidth((w) => clampWidth(w));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const commit = useCallback((w: number) => {
    latestRef.current = w;
    setWidth(w);
    writeWidth(w);
  }, []);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    document.body.classList.add('sidebar-resizing');
    e.preventDefault();
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const railWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rail-width')) || 56;
    pendingRef.current = clampWidth(e.clientX - railWidth);
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      if (pendingRef.current != null) {
        latestRef.current = pendingRef.current;
        applyWidth(pendingRef.current);
      }
    });
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setDragging(false);
    document.body.classList.remove('sidebar-resizing');
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    commit(pendingRef.current ?? latestRef.current);
    pendingRef.current = null;
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowLeft') commit(clampWidth(width - KEY_STEP));
    else if (e.key === 'ArrowRight') commit(clampWidth(width + KEY_STEP));
    else if (e.key === 'Home') commit(MIN_SIDEBAR_WIDTH);
    else if (e.key === 'End') commit(maxWidth());
    else return;
    e.preventDefault();
  }

  return (
    <div
      className={`sidebar-resizer no-print${dragging ? ' dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={MIN_SIDEBAR_WIDTH}
      aria-valuemax={maxWidth()}
      tabIndex={0}
      title={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => commit(DEFAULT_SIDEBAR_WIDTH)}
      onKeyDown={onKeyDown}
    />
  );
}
