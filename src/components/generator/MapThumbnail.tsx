import { memo, useEffect, useMemo, useRef } from 'react';
import { tileImageUrl, tokenImageUrl, useTileColourMode } from '../../data/assetManifest';
import type { TileColourMode } from '../../store/appSettingsStore';
import type { MapState } from '../../data/types';
import { buildThumbnailOps, type ThumbnailOps } from './thumbnailOps';

// One decoded <img> per URL for the whole session, shared by every thumbnail.
const imageCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(url: string): Promise<HTMLImageElement | null> {
  let p = imageCache.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
    imageCache.set(url, p);
  }
  return p;
}

async function draw(canvas: HTMLCanvasElement, ops: ThumbnailOps, tileColourMode: TileColourMode, isCancelled: () => boolean) {
  const [tileImgs, tokenImgs] = await Promise.all([
    Promise.all(ops.tiles.map((t) => loadImage(tileImageUrl(t.tileName, tileColourMode)))),
    Promise.all(ops.tokens.map((t) => loadImage(tokenImageUrl(t.tokenName)))),
  ]);
  const ctx = canvas.getContext('2d');
  if (!ctx || isCancelled()) return;
  const k = canvas.width / ops.width;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ops.tiles.forEach((t, i) => {
    const img = tileImgs[i];
    ctx.save();
    ctx.translate(t.cx * k, t.cy * k);
    ctx.rotate((t.rotation * Math.PI) / 180);
    if (img) ctx.drawImage(img, (-t.w / 2) * k, (-t.h / 2) * k, t.w * k, t.h * k);
    else {
      ctx.fillStyle = '#ccc';
      ctx.fillRect((-t.w / 2) * k, (-t.h / 2) * k, t.w * k, t.h * k);
    }
    ctx.restore();
  });
  ops.tokens.forEach((t, i) => {
    const img = tokenImgs[i];
    if (!img) return;
    const w = img.naturalWidth * t.scale * k;
    const h = img.naturalHeight * t.scale * k;
    ctx.save();
    ctx.translate(t.cx * k, t.cy * k);
    ctx.rotate((t.rotation * Math.PI) / 180);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  });
}

interface Props {
  map: Pick<MapState, 'tiles' | 'tokens'>;
  /** Longest side of the thumbnail in CSS pixels. */
  size: number;
  label: string;
  placeholder: string;
  className?: string;
}

/**
 * Static canvas render of a mission map (tiles with rotation, then tokens) -
 * not Fabric. Draws only once it scrolls into view and is memoized on the
 * map object, so a long preview list stays cheap.
 */
export const MapThumbnail = memo(function MapThumbnail({ map, size, label, placeholder, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tileColourMode = useTileColourMode();
  const ops = useMemo(() => buildThumbnailOps(map), [map]);
  const dpr = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const dims = ops ? { w: Math.round((size * ops.width) / Math.max(ops.width, ops.height)), h: Math.round((size * ops.height) / Math.max(ops.width, ops.height)) } : null;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !ops) return;
    let cancelled = false;
    const run = () => void draw(canvas, ops, tileColourMode, () => cancelled);
    if (typeof IntersectionObserver === 'undefined') {
      run();
      return () => {
        cancelled = true;
      };
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        run();
      }
    });
    io.observe(canvas);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [ops, tileColourMode, dims?.w, dims?.h]);

  if (!ops || !dims) {
    return (
      <span className={`gen-thumb gen-thumb-empty${className ? ` ${className}` : ''}`} style={{ width: size, height: size }}>
        {placeholder}
      </span>
    );
  }
  return (
    <canvas
      ref={ref}
      className={`gen-thumb${className ? ` ${className}` : ''}`}
      width={Math.round(dims.w * dpr)}
      height={Math.round(dims.h * dpr)}
      style={{ width: dims.w, height: dims.h }}
      role="img"
      aria-label={label}
    />
  );
});
