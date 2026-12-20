import { cssAssetUrl } from './editionThemes';

/**
 * Replaces `fill:${from}` with `fill:${to}` in SVG source text.
 * Returns `null` unless `fill:${from}` occurs exactly once, preventing silent
 * partial or broken recolouring if an SVG is re-exported.
 */
export function recolorSvgText(text: string, from: string, to: string): string | null {
  const needle = `fill:${from}`;
  const first = text.indexOf(needle);
  if (first === -1) return null;
  if (text.indexOf(needle, first + needle.length) !== -1) return null;
  return text.slice(0, first) + `fill:${to}` + text.slice(first + needle.length);
}

const cache = new Map<string, Promise<string>>();
const inFlight = new Set<Promise<string>>();

/**
 * Fetches an SVG from `public/`, recolours its single `fill:${from}` path to
 * `to`, and returns a vector `data:image/svg+xml` URL. Falls back to the
 * original asset URL (with a warning) on fetch failure or unexpected fill count.
 */
export function getRecoloredSvgUrl(path: string, from: string, to: string): Promise<string> {
  const key = `${path}|${from}|${to}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const originalUrl = cssAssetUrl(path);
  const promise = fetch(originalUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${originalUrl}`);
      return res.text();
    })
    .then((svgText) => {
      const recolored = recolorSvgText(svgText, from, to);
      if (recolored === null) {
        console.warn(`recolorSvg: expected exactly one "fill:${from}" in ${path}; falling back to original.`);
        return originalUrl;
      }
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(recolored)}`;
    })
    .catch((err) => {
      console.warn(`recolorSvg: failed to recolour ${path}; falling back to original.`, err);
      return originalUrl;
    });

  inFlight.add(promise);
  promise.finally(() => {
    inFlight.delete(promise);
  });
  cache.set(key, promise);
  return promise;
}

/** Resolves once all currently in-flight SVG recolour requests have settled. */
export async function whenRecolorsSettled(): Promise<void> {
  while (inFlight.size > 0) {
    await Promise.allSettled(Array.from(inFlight));
  }
}

/** Clears the cached recoloured SVG promises (for tests). */
export function clearRecolorCache(): void {
  cache.clear();
}
