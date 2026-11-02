import type { FaceAnnotation, FaceReview } from '../../../src/data/tileAnnotations/types';

/** File System Access API (Chromium); everything falls back to file inputs and downloads. */
type DirHandle = FileSystemDirectoryHandle;
interface PickerWindow {
  showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandle>;
}
export const hasFsAccess = () => typeof (window as unknown as PickerWindow).showDirectoryPicker === 'function';

export async function pickDirectory(mode: 'read' | 'readwrite'): Promise<DirHandle | null> {
  try {
    return await (window as unknown as PickerWindow).showDirectoryPicker!({ mode });
  } catch {
    return null; // cancelled
  }
}

export interface Loaded {
  proposals: Record<string, FaceAnnotation>;
  reviews: Record<string, FaceReview>;
  errors: string[];
}

const isReview = (j: unknown): j is FaceReview => !!j && typeof j === 'object' && (j as FaceReview).schema === 'tile-review/1';
const isAnnotation = (j: unknown): j is FaceAnnotation => !!j && typeof j === 'object' && (j as FaceAnnotation).schemaVersion === 1;

export async function loadFileList(files: File[]): Promise<Loaded> {
  const out: Loaded = { proposals: {}, reviews: {}, errors: [] };
  for (const f of files) {
    if (!f.name.endsWith('.json')) continue;
    try {
      const j: unknown = JSON.parse(await f.text());
      if (isReview(j)) out.reviews[j.face] = j;
      else if (isAnnotation(j)) out.proposals[j.face] = j;
      else out.errors.push(`${f.name}: not a tile annotation or review`);
    } catch (e) {
      out.errors.push(`${f.name}: ${String(e)}`);
    }
  }
  return out;
}

async function readJsonDir(dir: DirHandle): Promise<File[]> {
  const files: File[] = [];
  for await (const entry of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.json')) files.push(await (entry as FileSystemFileHandle).getFile());
  }
  return files;
}

/** Accepts `scripts/tiles` (with proposals/ and reviews/), or either folder itself. */
export async function loadDirectory(dir: DirHandle): Promise<{ loaded: Loaded; root: DirHandle | null }> {
  const files: File[] = [];
  let hasSub = false;
  for (const sub of ['proposals', 'reviews']) {
    try {
      files.push(...(await readJsonDir(await dir.getDirectoryHandle(sub))));
      hasSub = true;
    } catch {
      /* missing */
    }
  }
  if (!hasSub) files.push(...(await readJsonDir(dir)));
  return { loaded: await loadFileList(files), root: hasSub ? dir : null };
}

export function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Write `reviews/<face>.json` into the picked scripts/tiles folder, or download it. Returns where it went. */
export async function saveReview(root: DirHandle | null, review: FaceReview): Promise<string> {
  const text = JSON.stringify(review, null, 1) + '\n';
  const name = `${review.face}.json`;
  if (root) {
    try {
      const rev = await root.getDirectoryHandle('reviews', { create: true });
      const fh = await rev.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await w.write(text);
      await w.close();
      return `wrote reviews/${name}`;
    } catch (e) {
      console.warn('direct write failed, downloading instead', e);
    }
  }
  download(name, text);
  return `downloaded ${name} (move it into scripts/tiles/reviews/)`;
}

/** Index a hi-res art folder: face name -> object URL. */
export async function loadHiRes(dir: DirHandle): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for await (const entry of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (entry.kind !== 'file') continue;
    const m = /^(\d{1,2}[RV])\.(png|jpe?g|webp)$/i.exec(entry.name);
    if (m) out[m[1].toUpperCase()] = URL.createObjectURL(await (entry as FileSystemFileHandle).getFile());
  }
  return out;
}

export function hiResFromFiles(files: File[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of files) {
    const m = /^(\d{1,2}[RV])\.(png|jpe?g|webp)$/i.exec(f.name);
    if (m) out[m[1].toUpperCase()] = URL.createObjectURL(f);
  }
  return out;
}
