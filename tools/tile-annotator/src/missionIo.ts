import type { MissionAnnotation, MissionReview } from '../../../src/data/missionReview/types';

type DirHandle = FileSystemDirectoryHandle;

export interface MissionLoaded {
  proposals: Record<string, MissionAnnotation>;
  reviews: Record<string, MissionReview>;
  errors: string[];
}

const isReview = (j: unknown): j is MissionReview => !!j && typeof j === 'object' && (j as MissionReview).schema === 'mission-review/1';
const isProposal = (j: unknown): j is MissionAnnotation =>
  !!j && typeof j === 'object' && (j as MissionAnnotation).schemaVersion === 1 && typeof (j as MissionAnnotation).missionId === 'string';

export async function loadMissionFiles(files: File[]): Promise<MissionLoaded> {
  const out: MissionLoaded = { proposals: {}, reviews: {}, errors: [] };
  for (const f of files) {
    if (!f.name.endsWith('.json')) continue;
    try {
      const j: unknown = JSON.parse(await f.text());
      if (isReview(j)) out.reviews[j.missionId] = j;
      else if (isProposal(j)) out.proposals[j.missionId] = j;
      else out.errors.push(`${f.name}: not a mission proposal or review`);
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

/** Accepts `scripts/missions/review` (with proposals/ and reviews/), or either folder itself. */
export async function loadMissionDirectory(dir: DirHandle): Promise<{ loaded: MissionLoaded; root: DirHandle | null }> {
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
  return { loaded: await loadMissionFiles(files), root: hasSub ? dir : null };
}

function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Write `reviews/<id>.json` into the picked scripts/missions/review folder, or download it. Returns where it went. */
export async function saveMissionReview(root: DirHandle | null, review: MissionReview): Promise<string> {
  const text = JSON.stringify(review, null, 1) + '\n';
  const name = `${review.missionId}.json`;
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
  return `downloaded ${name} (move it into scripts/missions/review/reviews/)`;
}

/** Index a `scripts/missions/work` folder (one subfolder per mission): `<id>/<file>` -> object URL. */
export async function loadWorkImages(dir: DirHandle): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for await (const sub of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (sub.kind !== 'directory') continue;
    for await (const f of ((sub as FileSystemDirectoryHandle) as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
      if (f.kind === 'file' && /^map.*\.(png|jpe?g|webp)$/i.test(f.name)) out[`${sub.name}/${f.name}`] = URL.createObjectURL(await (f as FileSystemFileHandle).getFile());
    }
  }
  return out;
}

/** Fallback without the File System Access API: files from a webkitdirectory input / multi-select. */
export function workImagesFromFiles(files: File[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of files) {
    const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
    const parts = rel.split('/');
    if (parts.length >= 2 && /^map.*\.(png|jpe?g|webp)$/i.test(f.name)) out[`${parts[parts.length - 2]}/${f.name}`] = URL.createObjectURL(f);
  }
  return out;
}

/** URL of a mission's map picture: a picked folder wins, else the dev server's /mission-work route. */
export function mapImageUrl(mapUrls: Record<string, string>, missionId: string, file: string): string {
  return mapUrls[`${missionId}/${file}`] ?? `/mission-work/${encodeURIComponent(missionId)}/${encodeURIComponent(file)}`;
}
