import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultTokenScale, tileImageUrl, tokenImageUrl } from '../../../src/data/assetManifest';
import { GRID } from '../../../src/data/missionReview/validate';
import type { MissionAnnotation } from '../../../src/data/missionReview/types';
import { mapImageUrl } from './missionIo';
import { useMissionStore } from './missionStore';

export interface MView {
  /** Centre in library world px. */
  cx: number;
  cy: number;
  /** Zoom relative to the fit-to-bbox scale. */
  z: number;
}

export interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function bboxOf(a: MissionAnnotation): BBox {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const t of a.tiles) {
    xs.push(t.gridX * GRID, (t.gridX + 1) * GRID);
    ys.push(t.gridY * GRID, (t.gridY + 1) * GRID);
  }
  if (xs.length === 0) for (const i of a.images) (xs.push(i.x, i.x + i.w), ys.push(i.y, i.y + i.h));
  if (xs.length === 0) return { x0: 0, y0: 0, x1: GRID * 2, y1: GRID * 2 };
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export const fitView = (b: BBox): MView => ({ cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, z: 1 });

const sizeCache = new Map<string, { w: number; h: number }>();
/** Natural sizes of image urls (token art), loaded lazily; re-renders when one arrives. */
function useNaturalSizes(urls: string[]) {
  const [, bump] = useState(0);
  const key = urls.join('|');
  useEffect(() => {
    let alive = true;
    for (const u of new Set(urls)) {
      if (sizeCache.has(u)) continue;
      const img = new Image();
      img.onload = () => {
        sizeCache.set(u, { w: img.naturalWidth, h: img.naturalHeight });
        if (alive) bump((n) => n + 1);
      };
      img.src = u;
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (u: string) => sizeCache.get(u);
}

type Drag =
  | { t: 'pan'; sx: number; sy: number; cx: number; cy: number; moved: boolean }
  | { t: 'move'; type: 'tile' | 'token'; id: string; wx: number; wy: number; ox: number; oy: number; started: boolean };

interface Props {
  id: string;
  /** `official` = the printed map (read only); `recon` = the editable reconstruction. */
  kind: 'official' | 'recon';
  view: MView;
  setView(v: MView): void;
  bbox: BBox;
}

export function MissionCanvas({ id, kind, view, setView, bbox }: Props) {
  const a = useMissionStore((s) => s.work[id].annotation);
  const sel = useMissionStore((s) => s.sel);
  const overlay = useMissionStore((s) => s.overlay);
  const overlayOpacity = useMissionStore((s) => s.overlayOpacity);
  const tilesOpacity = useMissionStore((s) => s.tilesOpacity);
  const mapUrls = useMissionStore((s) => s.mapUrls);
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 600, h: 600 });
  const drag = useRef<Drag | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const [blinkOn, setBlinkOn] = useState(true);
  const [missing, setMissing] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const bw = Math.max(bbox.x1 - bbox.x0, GRID);
  const bh = Math.max(bbox.y1 - bbox.y0, GRID);
  const base = Math.min(size.w / (bw * 1.12), size.h / (bh * 1.12));
  const sc = base * view.z;
  const baseRef = useRef(base);
  baseRef.current = base;

  // Non-passive wheel: zoom at the cursor.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      const s0 = baseRef.current * v.z;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left - el.clientWidth / 2;
      const my = e.clientY - rect.top - el.clientHeight / 2;
      const z2 = Math.max(0.3, Math.min(40, v.z * Math.exp(-e.deltaY * 0.0015)));
      const s1 = baseRef.current * z2;
      const wx = v.cx + mx / s0;
      const wy = v.cy + my / s0;
      setView({ z: z2, cx: wx - mx / s1, cy: wy - my / s1 });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [setView]);

  useEffect(() => {
    if (overlay !== 'blink') return;
    const t = window.setInterval(() => setBlinkOn((b) => !b), 700);
    return () => window.clearInterval(t);
  }, [overlay]);

  const toWorld = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - size.w / 2) / sc + view.cx, y: (e.clientY - r.top - size.h / 2) / sc + view.cy };
  };

  const tokenUrls = useMemo(() => a.tokens.map((k) => tokenImageUrl(k.tokenName)), [a.tokens]);
  const natural = useNaturalSizes(tokenUrls);

  const onItemDown = (e: React.PointerEvent, type: 'tile' | 'token', itemId: string) => {
    if (kind !== 'recon' || e.button !== 0) return;
    e.stopPropagation();
    const st = useMissionStore.getState();
    st.setSel({ type, id: itemId });
    const item = (type === 'tile' ? a.tiles : a.tokens).find((x) => x.id === itemId)!;
    const w = toWorld(e);
    const ox = type === 'tile' ? (item as { gridX: number }).gridX : (item as { x: number }).x;
    const oy = type === 'tile' ? (item as { gridY: number }).gridY : (item as { y: number }).y;
    drag.current = { t: 'move', type, id: itemId, wx: w.x, wy: w.y, ox, oy, started: false };
    ref.current!.setPointerCapture(e.pointerId);
  };

  const onDown = (e: React.PointerEvent) => {
    if (drag.current) return;
    if (e.button === 0 || e.button === 1) {
      drag.current = { t: 'pan', sx: e.clientX, sy: e.clientY, cx: view.cx, cy: view.cy, moved: false };
      ref.current!.setPointerCapture(e.pointerId);
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.t === 'pan') {
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
      setView({ ...view, cx: d.cx - dx / sc, cy: d.cy - dy / sc });
      return;
    }
    const w = toWorld(e);
    const dx = w.x - d.wx;
    const dy = w.y - d.wy;
    if (!d.started) {
      if (Math.abs(dx) + Math.abs(dy) < 2 / sc) return;
      useMissionStore.getState().snapshot();
      d.started = true;
    }
    useMissionStore.getState().live((m) => {
      if (d.type === 'tile') {
        const t = m.tiles.find((x) => x.id === d.id);
        if (t) {
          t.gridX = Math.round((d.ox + dx / GRID) * 2) / 2;
          t.gridY = Math.round((d.oy + dy / GRID) * 2) / 2;
        }
      } else {
        const k = m.tokens.find((x) => x.id === d.id);
        if (k) {
          k.x = Math.round((d.ox + dx) * 10) / 10;
          k.y = Math.round((d.oy + dy) * 10) / 10;
        }
      }
    });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (ref.current?.hasPointerCapture(e.pointerId)) ref.current.releasePointerCapture(e.pointerId);
    if (d?.t === 'pan' && !d.moved) useMissionStore.getState().setSel(null);
  };

  const imgs = a.images.map((im) => ({ ...im, url: mapImageUrl(mapUrls, id, im.file) }));
  const showImages = kind === 'official' || overlay !== 'off';
  const imgOpacity = kind === 'official' ? 1 : overlay === 'blink' ? (blinkOn ? 1 : 0) : overlayOpacity;
  const anyMissing = imgs.some((im) => missing[im.url]);

  return (
    <svg
      ref={ref}
      className={`pane mission-pane ${kind}`}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <g transform={`translate(${size.w / 2 - view.cx * sc} ${size.h / 2 - view.cy * sc}) scale(${sc})`}>
        {kind === 'official' &&
          imgs.map((im) => (
            <image key={im.file} href={im.url} x={im.x} y={im.y} width={im.w} height={im.h} preserveAspectRatio="none" onError={() => setMissing((m) => ({ ...m, [im.url]: true }))} />
          ))}
        {kind === 'official' &&
          a.tiles.map((t) => (
            <rect key={t.id} x={t.gridX * GRID} y={t.gridY * GRID} width={GRID} height={GRID} fill="none" stroke="#4f8bff" strokeOpacity={0.55} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          ))}
        {kind === 'recon' &&
          a.tiles.map((t) => {
            const cx = (t.gridX + 0.5) * GRID;
            const cy = (t.gridY + 0.5) * GRID;
            const selected = sel?.type === 'tile' && sel.id === t.id;
            return (
              <g key={t.id} transform={`translate(${cx} ${cy}) rotate(${t.rotation})`} onPointerDown={(e) => onItemDown(e, 'tile', t.id)} style={{ cursor: 'move' }}>
                <image href={tileImageUrl(t.tileName)} x={-GRID / 2} y={-GRID / 2} width={GRID} height={GRID} opacity={tilesOpacity} />
                <rect x={-GRID / 2} y={-GRID / 2} width={GRID} height={GRID} fill="none" stroke={selected ? '#ffe14a' : '#ffffff55'} strokeWidth={selected ? 3 : 1} vectorEffect="non-scaling-stroke" />
                {/* arrow = the tile's "up" edge, so rotation is readable */}
                <path d={`M0 ${-GRID / 2 + 4} l -7 11 h 14 z`} fill={selected ? '#ffe14a' : '#ffffff88'} />
              </g>
            );
          })}
        {kind === 'recon' &&
          a.tokens.map((k) => {
            const url = tokenImageUrl(k.tokenName);
            const n = natural(url);
            const s = k.scale ?? defaultTokenScale(k.tokenName);
            const w = (n?.w ?? 60) * s;
            const h = (n?.h ?? 60) * s;
            const selected = sel?.type === 'token' && sel.id === k.id;
            return (
              <g key={k.id} transform={`translate(${k.x} ${k.y}) rotate(${k.rotation})`} onPointerDown={(e) => onItemDown(e, 'token', k.id)} style={{ cursor: 'move' }}>
                <image href={url} x={-w / 2} y={-h / 2} width={w} height={h} />
                <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="transparent" stroke={selected ? '#ffe14a' : 'none'} strokeWidth={2} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        {kind === 'recon' && showImages &&
          imgs.map((im) => (
            <image key={im.file} href={im.url} x={im.x} y={im.y} width={im.w} height={im.h} preserveAspectRatio="none" opacity={imgOpacity} pointerEvents="none" onError={() => setMissing((m) => ({ ...m, [im.url]: true }))} />
          ))}
      </g>
      {kind === 'official' && (anyMissing || imgs.length === 0) && (
        <text x={14} y={64} fill="#ffb84a" fontSize={13}>
          {imgs.length === 0 ? 'This mission has no map picture.' : 'Map picture not found. Run the dev server from the repo (scripts/missions/work is served at /mission-work) or use "Map images...".'}
        </text>
      )}
    </svg>
  );
}
