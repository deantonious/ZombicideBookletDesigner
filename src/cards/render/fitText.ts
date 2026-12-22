export interface FitTextOptions {
  text: string;
  maxWidthMm: number;
  fontSizeMm: number;
  minFontSizeMm?: number;
  fontFamily: string;
  fontWeight?: number | string;
  fontStyle?: string;
  letterSpacingEm?: number;
  minLetterSpacingEm?: number;
  stepMm?: number;
}

export interface FitTextResult {
  fontSizeMm: number;
  letterSpacingEm: number;
  measuredWidthMm: number;
}

const MAX_CACHE = 800;
const MEASURE_SCALE = 10;
const cache = new Map<string, FitTextResult>();

let measureSvg: SVGSVGElement | null = null;
let measureTextEl: SVGTextElement | null = null;

function ensureMeasureNode(): SVGTextElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (measureTextEl && measureSvg && document.body.contains(measureSvg)) {
    return measureTextEl;
  }
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', `0 0 ${1000 * MEASURE_SCALE} ${50 * MEASURE_SCALE}`);
  svg.style.position = 'fixed';
  svg.style.left = '-99999px';
  svg.style.top = '-99999px';
  svg.style.width = `${1000 * MEASURE_SCALE}px`;
  svg.style.height = `${50 * MEASURE_SCALE}px`;
  svg.style.visibility = 'hidden';
  svg.style.pointerEvents = 'none';
  const textEl = document.createElementNS(ns, 'text');
  svg.appendChild(textEl);
  document.body.appendChild(svg);
  measureSvg = svg;
  measureTextEl = textEl;
  return textEl;
}

function estimateWidthMm(text: string, fontSizeMm: number, letterSpacingEm: number, fontFamily: string): number {
  const isCondensed = /condensed|oswald|antonio|crackhouse/i.test(fontFamily);
  const avgAdvance = /cardnotedisplay/i.test(fontFamily) ? 0.45 : isCondensed ? 0.48 : 0.56;
  const charWidths = Array.from(text).reduce((sum, ch) => {
    if (ch === ' ') return sum + avgAdvance * 0.5;
    if ('ilI1!.,:;|'.includes(ch)) return sum + avgAdvance * 0.48;
    if ('MWmw@%#'.includes(ch)) return sum + avgAdvance * 1.35;
    return sum + avgAdvance;
  }, 0);
  const spacingTotal = Math.max(0, text.length - 1) * letterSpacingEm;
  return Math.max(0, (charWidths + spacingTotal) * fontSizeMm);
}

export function measureTextWidthMm(
  text: string,
  fontSizeMm: number,
  fontFamily: string,
  fontWeight: number | string = 400,
  fontStyle = 'normal',
  letterSpacingEm = 0,
): number {
  if (!text) return 0;
  const node = ensureMeasureNode();
  if (!node) {
    return estimateWidthMm(text, fontSizeMm, letterSpacingEm, fontFamily);
  }
  node.setAttribute('font-family', fontFamily);
  node.setAttribute('font-size', `${fontSizeMm * MEASURE_SCALE}`);
  node.setAttribute('font-weight', String(fontWeight));
  node.setAttribute('font-style', fontStyle);
  node.setAttribute('letter-spacing', `${letterSpacingEm}em`);
  node.textContent = text;
  try {
    const len = node.getComputedTextLength();
    return Number.isFinite(len) && len > 0
      ? len / MEASURE_SCALE
      : estimateWidthMm(text, fontSizeMm, letterSpacingEm, fontFamily);
  } catch {
    return estimateWidthMm(text, fontSizeMm, letterSpacingEm, fontFamily);
  }
}

export function clearFitTextCache(): void {
  cache.clear();
}

/**
 * Shrinks fontSizeMm down to minFontSizeMm, then letterSpacingEm down to
 * minLetterSpacingEm, until `text` fits inside `maxWidthMm`.
 */
export function fitText(opts: FitTextOptions): FitTextResult {
  const {
    text,
    maxWidthMm,
    fontSizeMm,
    minFontSizeMm = Math.max(1.2, fontSizeMm * 0.55),
    fontFamily,
    fontWeight = 400,
    fontStyle = 'normal',
    letterSpacingEm = 0,
    minLetterSpacingEm = -0.045,
    stepMm = 0.1,
  } = opts;

  const key = [
    text,
    maxWidthMm.toFixed(2),
    fontSizeMm.toFixed(2),
    minFontSizeMm.toFixed(2),
    fontFamily,
    String(fontWeight),
    fontStyle,
    letterSpacingEm.toFixed(3),
    minLetterSpacingEm.toFixed(3),
  ].join('|');

  const hit = cache.get(key);
  if (hit) return hit;

  let curSize = fontSizeMm;
  let curTrack = letterSpacingEm;
  let width = measureTextWidthMm(text, curSize, fontFamily, fontWeight, fontStyle, curTrack);

  // Phase 1: shrink font size
  while (width > maxWidthMm && curSize - stepMm >= minFontSizeMm) {
    curSize = Math.round((curSize - stepMm) * 100) / 100;
    width = measureTextWidthMm(text, curSize, fontFamily, fontWeight, fontStyle, curTrack);
  }

  // Clamp at minFontSizeMm if still slightly over
  if (width > maxWidthMm && curSize > minFontSizeMm) {
    curSize = minFontSizeMm;
    width = measureTextWidthMm(text, curSize, fontFamily, fontWeight, fontStyle, curTrack);
  }

  // Phase 2: tighten tracking
  const trackStep = 0.005;
  while (width > maxWidthMm && curTrack - trackStep >= minLetterSpacingEm) {
    curTrack = Math.round((curTrack - trackStep) * 1000) / 1000;
    width = measureTextWidthMm(text, curSize, fontFamily, fontWeight, fontStyle, curTrack);
  }

  if (width > maxWidthMm && curTrack > minLetterSpacingEm) {
    curTrack = minLetterSpacingEm;
    width = measureTextWidthMm(text, curSize, fontFamily, fontWeight, fontStyle, curTrack);
  }

  const result: FitTextResult = {
    fontSizeMm: curSize,
    letterSpacingEm: curTrack,
    measuredWidthMm: width,
  };

  if (cache.size >= MAX_CACHE) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }
  cache.set(key, result);
  return result;
}
