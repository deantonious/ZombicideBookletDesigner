const MAX_THUMB_DIM = 240;
const THUMB_QUALITY = 0.78;
const MAX_CACHE_ENTRIES = 64;

const thumbCache = new Map<string, string | undefined>();

/**
 * Computes an O(1) cache key from string length plus a 32-bit FNV-1a hash
 * over sampled windows so multi-megabyte data URLs are never fully hashed on
 * every autosave.
 */
function quickSourceKey(src: string): string {
  const len = src.length;
  let hash = 0x811c9dc5;

  const mix = (start: number, count: number) => {
    const end = Math.min(len, start + count);
    for (let i = Math.max(0, start); i < end; i++) {
      hash ^= src.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  };

  if (len <= 512) {
    mix(0, len);
  } else {
    mix(0, 64);
    mix(Math.floor(len / 2) - 32, 64);
    mix(len - 64, 64);
    const step = Math.floor(len / 9);
    for (let k = 1; k <= 8; k++) {
      mix(k * step, 16);
    }
  }

  return `${len}:${(hash >>> 0).toString(16)}`;
}

function setCacheEntry(key: string, value: string | undefined): void {
  if (thumbCache.has(key)) thumbCache.delete(key);
  thumbCache.set(key, value);
  if (thumbCache.size > MAX_CACHE_ENTRIES) {
    const oldest = thumbCache.keys().next().value;
    if (oldest !== undefined) thumbCache.delete(oldest);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load cover image'));
    img.src = src;
  });
}

/**
 * Renders a small JPEG thumbnail (longest side <= 240 px) for a campaign cover
 * illustration. Safe to call in Node tests (returns undefined without DOM).
 */
export async function generateCoverThumb(
  src: string | null | undefined,
): Promise<string | undefined> {
  if (!src) return undefined;
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return undefined;
  }

  const key = quickSourceKey(src);
  if (thumbCache.has(key)) {
    return thumbCache.get(key);
  }

  try {
    const img = await loadImage(src);
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (!nw || !nh) {
      setCacheEntry(key, undefined);
      return undefined;
    }

    const scale = Math.min(1, MAX_THUMB_DIM / Math.max(nw, nh));
    const width = Math.max(1, Math.round(nw * scale));
    const height = Math.max(1, Math.round(nh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCacheEntry(key, undefined);
      return undefined;
    }

    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', THUMB_QUALITY);
    const result = dataUrl.startsWith('data:image/jpeg') ? dataUrl : undefined;
    setCacheEntry(key, result);
    return result;
  } catch {
    setCacheEntry(key, undefined);
    return undefined;
  }
}

export function clearCoverThumbCache(): void {
  thumbCache.clear();
}
