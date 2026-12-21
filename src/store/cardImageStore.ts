import { useEffect, useState } from 'react';
import { del as idbDel, get as idbGet, keys as idbKeys, set as idbSet } from 'idb-keyval';
import { assetUrl, tileImageUrl } from '../data/assetManifest';
import { isTileImageId, parseTileImageId } from '../data/cards/tileArt';

const KEY_PREFIX = 'zc-card-img:';
const META_PREFIX = 'zc-card-img-meta:';
const IDB_PREFIX = 'idb:';
const BUILTIN_PREFIX = 'builtin:';

const blobUrlCache = new Map<string, string>();
const dataUrlCache = new Map<string, string>();
const uploadListeners = new Set<() => void>();

function notifyUploadListeners(): void {
  for (const fn of uploadListeners) fn();
}

export function subscribeUploadedCardImages(listener: () => void): () => void {
  uploadListeners.add(listener);
  return () => {
    uploadListeners.delete(listener);
  };
}

export function isIdbImageId(imageId: string): boolean {
  return imageId.startsWith(IDB_PREFIX);
}

export function isBuiltinImageId(imageId: string): boolean {
  return imageId.startsWith(BUILTIN_PREFIX);
}

export function idbKeyForImageId(imageId: string): string {
  const hash = imageId.slice(IDB_PREFIX.length);
  return `${KEY_PREFIX}${hash}`;
}

function metaKeyForImageId(imageId: string): string {
  const hash = imageId.slice(IDB_PREFIX.length);
  return `${META_PREFIX}${hash}`;
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash for insecure non-localhost HTTP contexts
  const arr = new Uint8Array(bytes);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < arr.length; i++) {
    h1 ^= arr[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= arr[arr.length - 1 - i];
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}-${arr.length}`;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

/** Downscale an image blob/file so its longest side does not exceed maxPx (preserves alpha). */
async function downscaleIfNeeded(blob: Blob, maxPx = 2200): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return blob;
  if (blob.type === 'image/svg+xml') return blob;

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image'));
      el.src = url;
    });
    const longest = Math.max(img.naturalWidth, img.naturalHeight);
    if (longest <= maxPx) return blob;
    const scale = maxPx / longest;
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(img, 0, 0, w, h);
    const outType = blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? blob), outType, 0.92);
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function saveCardImageBlob(blob: Blob, maxPx = 2200, label?: string): Promise<string> {
  const processed = await downscaleIfNeeded(blob, maxPx);
  const bytes = await processed.arrayBuffer();
  const hash = await sha256Hex(bytes);
  const imageId = `${IDB_PREFIX}${hash}`;
  const existing = await idbGet<Blob>(idbKeyForImageId(imageId));
  if (!existing) {
    await idbSet(idbKeyForImageId(imageId), processed);
  }
  if (label && label.trim()) {
    await idbSet(metaKeyForImageId(imageId), label.trim());
  }
  notifyUploadListeners();
  return imageId;
}

export async function saveUploadedCardImage(file: File, maxPx = 2200): Promise<string> {
  const cleanName = file.name ? file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : undefined;
  return saveCardImageBlob(file, maxPx, cleanName);
}

export async function saveDataUrlCardImage(dataUrl: string, preferredImageId?: string): Promise<string> {
  const blob = await dataUrlToBlob(dataUrl);
  if (preferredImageId && isIdbImageId(preferredImageId)) {
    const existing = await idbGet<Blob>(idbKeyForImageId(preferredImageId));
    if (!existing) {
      await idbSet(idbKeyForImageId(preferredImageId), blob);
    }
    notifyUploadListeners();
    return preferredImageId;
  }
  return saveCardImageBlob(blob);
}

export interface UploadedCardImageEntry {
  imageId: string;
  label: string;
  src: string;
}

/** Lists all user-uploaded card images stored in IndexedDB with cached object URLs. */
export async function listUploadedCardImages(): Promise<UploadedCardImageEntry[]> {
  try {
    const allKeys = await idbKeys();
    const imgKeys = allKeys
      .filter((k): k is string => typeof k === 'string' && k.startsWith(KEY_PREFIX));
    const entries: UploadedCardImageEntry[] = [];
    for (const k of imgKeys) {
      const hash = k.slice(KEY_PREFIX.length);
      const imageId = `${IDB_PREFIX}${hash}`;
      const src = await resolveCardImageSrc(imageId);
      if (!src) continue;
      const meta = await idbGet<string>(metaKeyForImageId(imageId));
      const label = typeof meta === 'string' && meta.trim() ? meta.trim() : `Upload ${hash.slice(0, 6)}`;
      entries.push({ imageId, label, src });
    }
    return entries;
  } catch (err) {
    console.error('Failed to list uploaded card images', err);
    return [];
  }
}

function evictImageCaches(imageId: string): void {
  const cachedBlobUrl = blobUrlCache.get(imageId);
  if (cachedBlobUrl) {
    URL.revokeObjectURL(cachedBlobUrl);
    blobUrlCache.delete(imageId);
  }
  dataUrlCache.delete(imageId);
}

/** Deletes a single uploaded card image and its metadata from IndexedDB and caches. */
export async function deleteCardImage(imageId: string): Promise<void> {
  if (!isIdbImageId(imageId)) return;
  evictImageCaches(imageId);
  await idbDel(idbKeyForImageId(imageId));
  await idbDel(metaKeyForImageId(imageId));
  notifyUploadListeners();
}

/** Deletes all uploaded card images (and orphaned metadata) not in `referencedIds`. */
export async function cleanupUnusedCardImages(referencedIds: ReadonlySet<string>): Promise<number> {
  const allKeys = await idbKeys();
  let deleted = 0;
  let changed = false;
  for (const k of allKeys) {
    if (typeof k !== 'string') continue;
    if (k.startsWith(KEY_PREFIX)) {
      const hash = k.slice(KEY_PREFIX.length);
      const imageId = `${IDB_PREFIX}${hash}`;
      if (!referencedIds.has(imageId)) {
        evictImageCaches(imageId);
        await idbDel(k);
        await idbDel(`${META_PREFIX}${hash}`);
        deleted += 1;
        changed = true;
      }
    } else if (k.startsWith(META_PREFIX)) {
      const hash = k.slice(META_PREFIX.length);
      const imageId = `${IDB_PREFIX}${hash}`;
      if (!referencedIds.has(imageId)) {
        await idbDel(k);
        changed = true;
      }
    }
  }
  if (changed) notifyUploadListeners();
  return deleted;
}

export async function getCardImageBlob(imageId: string): Promise<Blob | null> {
  if (!isIdbImageId(imageId)) return null;
  try {
    const stored = await idbGet<Blob>(idbKeyForImageId(imageId));
    return stored ?? null;
  } catch (err) {
    console.error('Failed to load card image blob', imageId, err);
    return null;
  }
}

export async function getCardImageDataUrl(imageId: string): Promise<string | null> {
  if (!imageId) return null;
  if (dataUrlCache.has(imageId)) return dataUrlCache.get(imageId)!;

  if (isTileImageId(imageId)) {
    const parsed = parseTileImageId(imageId);
    if (!parsed) return null;
    const url = tileImageUrl(parsed.name, parsed.colour);
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await blobToDataUrl(blob);
    dataUrlCache.set(imageId, dataUrl);
    return dataUrl;
  }

  if (isBuiltinImageId(imageId)) {
    const url = assetUrl(imageId.slice(BUILTIN_PREFIX.length));
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await blobToDataUrl(blob);
    dataUrlCache.set(imageId, dataUrl);
    return dataUrl;
  }

  if (isIdbImageId(imageId)) {
    const blob = await getCardImageBlob(imageId);
    if (!blob) return null;
    const dataUrl = await blobToDataUrl(blob);
    dataUrlCache.set(imageId, dataUrl);
    return dataUrl;
  }

  if (imageId.startsWith('data:')) {
    return imageId;
  }

  return null;
}

export async function resolveCardImageSrc(imageId: string): Promise<string | null> {
  if (!imageId) return null;
  if (isTileImageId(imageId)) {
    const parsed = parseTileImageId(imageId);
    return parsed ? tileImageUrl(parsed.name, parsed.colour) : null;
  }
  if (isBuiltinImageId(imageId)) {
    return assetUrl(imageId.slice(BUILTIN_PREFIX.length));
  }
  if (imageId.startsWith('data:') || imageId.startsWith('blob:')) {
    return imageId;
  }
  if (isIdbImageId(imageId)) {
    const cached = blobUrlCache.get(imageId);
    if (cached) return cached;
    const blob = await getCardImageBlob(imageId);
    if (!blob) return null;
    const objUrl = URL.createObjectURL(blob);
    blobUrlCache.set(imageId, objUrl);
    return objUrl;
  }
  return assetUrl(imageId);
}

/** React hook resolving any ImageRef.imageId to a browser-loadable src URL. */
export function useCardImageSrc(imageId: string | undefined): string | null {
  const syncSrc = (() => {
    if (!imageId) return null;
    if (isTileImageId(imageId)) {
      const parsed = parseTileImageId(imageId);
      return parsed ? tileImageUrl(parsed.name, parsed.colour) : null;
    }
    if (isBuiltinImageId(imageId)) return assetUrl(imageId.slice(BUILTIN_PREFIX.length));
    if (imageId.startsWith('data:') || imageId.startsWith('blob:')) return imageId;
    return blobUrlCache.get(imageId) ?? null;
  })();

  const [asyncSrc, setAsyncSrc] = useState<{ id: string; src: string | null } | null>(null);

  useEffect(() => {
    if (!imageId || !isIdbImageId(imageId) || blobUrlCache.has(imageId)) return;
    let cancelled = false;
    resolveCardImageSrc(imageId).then((src) => {
      if (!cancelled) setAsyncSrc({ id: imageId, src });
    });
    return () => {
      cancelled = true;
    };
  }, [imageId]);

  if (!imageId) return null;
  if (syncSrc) return syncSrc;
  if (asyncSrc && asyncSrc.id === imageId) return asyncSrc.src;
  return null;
}
