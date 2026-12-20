import { createRoot } from 'react-dom/client';
import { createElement } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { CARD_DIMENSIONS, type StudioCard } from '../../data/cards/types';
import { CardFace, type CardSide } from './CardFace';

const MM_PER_INCH = 25.4;

const imageDataUrlCache = new Map<string, Promise<string | null>>();
let fontCssCache: Promise<string> | null = null;

interface FontFaceSpec {
  family: string;
  path: string;
  format: string;
  weight: string;
  style: string;
}

const CARD_FONT_SPECS: FontFaceSpec[] = [
  {
    family: 'CardCondensed',
    path: 'fonts/CardCondensed/Oswald-Variable.ttf',
    format: 'truetype',
    weight: '200 700',
    style: 'normal',
  },
  {
    family: 'CardNoteDisplay',
    path: 'fonts/CardNote/ZombicideNote.ttf',
    format: 'truetype',
    weight: '400',
    style: 'normal',
  },
  {
    family: 'GorriSans',
    path: 'fonts/GorriSans.ttf',
    format: 'truetype',
    weight: '400',
    style: 'normal',
  },
  {
    family: 'WC_Rhesus_B_Bta',
    path: 'fonts/WC_Rhesus_B_Bta.ttf',
    format: 'truetype',
    weight: '400',
    style: 'normal',
  },
  {
    family: 'Crackhouse',
    path: 'fonts/Crackhouse.ttf',
    format: 'truetype',
    weight: '400',
    style: 'normal',
  },
  {
    family: 'Interstate',
    path: 'fonts/Interstate/InterstateRegularCondense.otf',
    format: 'opentype',
    weight: '400',
    style: 'normal',
  },
  {
    family: 'Interstate',
    path: 'fonts/Interstate/InterstateBoldCondensed.otf',
    format: 'opentype',
    weight: '700',
    style: 'normal',
  },
  {
    family: 'Interstate',
    path: 'fonts/Interstate/InterstateBlackCondensed.otf',
    format: 'opentype',
    weight: '900',
    style: 'normal',
  },
];

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error ?? new Error('Failed to encode data URL'));
    r.readAsDataURL(blob);
  });
}

async function fetchAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  if (imageDataUrlCache.has(url)) return imageDataUrlCache.get(url)!;
  const promise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      return await blobToDataUrl(blob);
    } catch {
      return null;
    }
  })();
  // Do not permanently cache blob: URLs that might be revoked
  if (!url.startsWith('blob:')) {
    imageDataUrlCache.set(url, promise);
  }
  return promise;
}

async function buildEmbeddedFontCss(): Promise<string> {
  if (fontCssCache) return fontCssCache;
  fontCssCache = (async () => {
    const parts: string[] = [];
    for (const spec of CARD_FONT_SPECS) {
      const dataUrl = await fetchAsDataUrl(assetUrl(spec.path));
      if (!dataUrl) continue;
      parts.push(
        `@font-face{font-family:'${spec.family}';src:url(${dataUrl}) format('${spec.format}');font-weight:${spec.weight};font-style:${spec.style};}`,
      );
    }
    return parts.join('\n');
  })();
  return fontCssCache;
}

export interface RasterizeOptions {
  trimWidthMm: number;
  trimHeightMm: number;
  /** Full bleed baked into the source SVG viewBox (default 3 mm). */
  fullBleedMm?: number;
  /** Bleed to include in the output raster (0..fullBleedMm). Defaults to fullBleedMm when bleed=true, else 0. */
  bleedMm?: number;
  bleed?: boolean;
  /** Background colour behind transparent areas, or null for transparent. */
  background?: string | null;
}

/**
 * Clones an SVG element, strips preview-only guides, inlines every <image>
 * and @font-face as base64 data URLs, and rasterizes at exact DPI onto a canvas.
 */
export async function rasterizeCardSvg(
  svgEl: SVGSVGElement,
  dpi: number,
  opts: RasterizeOptions,
): Promise<Blob> {
  const fullBleedMm = opts.fullBleedMm ?? 3;
  const bleedMm =
    opts.bleedMm !== undefined
      ? Math.max(0, Math.min(fullBleedMm, opts.bleedMm))
      : opts.bleed
        ? fullBleedMm
        : 0;

  const outWidthMm = opts.trimWidthMm + 2 * bleedMm;
  const outHeightMm = opts.trimHeightMm + 2 * bleedMm;
  const offsetMm = fullBleedMm - bleedMm;

  const pxW = Math.max(1, Math.round((outWidthMm / MM_PER_INCH) * dpi));
  const pxH = Math.max(1, Math.round((outHeightMm / MM_PER_INCH) * dpi));

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('viewBox', `${offsetMm} ${offsetMm} ${outWidthMm} ${outHeightMm}`);
  clone.setAttribute('width', String(pxW));
  clone.setAttribute('height', String(pxH));
  clone.removeAttribute('style');

  // Remove preview guides (trim lines, safe area, drag hints)
  clone.querySelectorAll('[data-card-guide]').forEach((el) => el.remove());

  // Inline every <image> href as a data URL
  const images = Array.from(clone.querySelectorAll('image'));
  await Promise.all(
    images.map(async (img) => {
      const href = img.getAttribute('href') || img.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      if (!href || href.startsWith('data:')) return;
      const inlined = await fetchAsDataUrl(href);
      if (inlined) {
        img.setAttribute('href', inlined);
        img.removeAttribute('xlink:href');
      }
    }),
  );

  // Inject embedded fonts inside <defs><style>
  const fontCss = await buildEmbeddedFontCss();
  if (fontCss) {
    const ns = 'http://www.w3.org/2000/svg';
    let defs = clone.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS(ns, 'defs');
      clone.insertBefore(defs, clone.firstChild);
    }
    const style = document.createElementNS(ns, 'style');
    style.textContent = fontCss;
    defs.insertBefore(style, defs.firstChild);
  }

  const serialized = new XMLSerializer().serializeToString(clone);
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = (e) => reject(new Error(`Failed to decode serialized SVG: ${String(e)}`));
      img.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    if (opts.background) {
      ctx.fillStyle = opts.background;
      ctx.fillRect(0, 0, pxW, pxH);
    }
    ctx.drawImage(loaded, 0, 0, pxW, pxH);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('canvas.toBlob returned null'))),
        'image/png',
      );
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

async function waitForSvgReady(container: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const imgs = Array.from(container.querySelectorAll('image'));
  await Promise.all(
    imgs.map(async (img) => {
      const href = img.getAttribute('href') || '';
      if (!href || href.startsWith('data:')) return;
      await fetchAsDataUrl(href);
    }),
  );
  // Two animation frames so React + async image hooks settle completely
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
}

/**
 * Mounts a CardFace offscreen, waits for async IDB image hooks and fonts to settle,
 * rasterizes to PNG Blob at `dpi` with `bleedMm`, and cleans up cleanly.
 */
export async function rasterizeCardFaceOffscreen(
  card: StudioCard,
  side: CardSide,
  dpi: number,
  bleedMm = 0,
): Promise<Blob> {
  const dim = CARD_DIMENSIONS[card.type];
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '-99999px';
  host.style.width = `${dim.trimWidthMm + 2 * dim.bleedMm}mm`;
  host.style.height = `${dim.trimHeightMm + 2 * dim.bleedMm}mm`;
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  const root = createRoot(host);
  try {
    root.render(createElement(CardFace, { card, side, showGuides: false }));
    // Wait until React commits the <svg> (handles busy main thread / many concurrent roots)
    const deadline = performance.now() + 3000;
    let svgEl: SVGSVGElement | null = null;
    while (!svgEl && performance.now() < deadline) {
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      svgEl = host.querySelector('svg');
    }
    if (!svgEl) throw new Error('CardFace did not render an <svg> element');

    await waitForSvgReady(host);
    // Give async IDB image hook one extra micro-settle if an image wasn't mounted on frame 1
    await new Promise<void>((r) => setTimeout(r, 40));
    await waitForSvgReady(host);

    svgEl = host.querySelector('svg');
    if (!svgEl) throw new Error('CardFace did not render an <svg> element');
    return await rasterizeCardSvg(svgEl, dpi, {
      trimWidthMm: dim.trimWidthMm,
      trimHeightMm: dim.trimHeightMm,
      fullBleedMm: dim.bleedMm,
      bleedMm,
      background: '#ffffff',
    });
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function downloadPngBlob(blob: Blob, filename: string): Promise<void> {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
