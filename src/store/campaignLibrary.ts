import {
  del as idbDel,
  get as idbGet,
  keys as idbKeys,
  set as idbSet,
  update as idbUpdate,
} from 'idb-keyval';
import { nanoid } from 'nanoid';
import { createExampleCampaign } from '../data/exampleCampaign';
import { createCampaign } from '../data/factories';
import type { Campaign } from '../data/types';
import { generateCoverThumb } from './coverThumb';

export const LEGACY_STORAGE_KEY = 'zombicide-campaign';
export const INDEX_KEY = 'zc-campaign-index';
export const ACTIVE_KEY = 'zc-active-campaign';

export function campaignBodyKey(id: string): string {
  return `zc-campaign:${id}`;
}

export interface CampaignMeta {
  id: string;
  title: string;
  author?: string;
  edition: string;
  missionCount: number;
  createdAt: number;
  updatedAt: number;
  coverThumb?: string;
}

export interface LibraryStorage {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  update<T>(key: string, updater: (prev: T | undefined) => T): Promise<void>;
  keys(): Promise<IDBValidKey[]>;
}

export const idbStorage: LibraryStorage = {
  get: <T>(key: string) => idbGet<T>(key),
  set: (key: string, value: unknown) => idbSet(key, value),
  del: (key: string) => idbDel(key),
  update: <T>(key: string, updater: (prev: T | undefined) => T) => idbUpdate<T>(key, updater),
  keys: () => idbKeys(),
};

function cloneValue<T>(value: T): T {
  if (value === undefined || value === null || typeof value !== 'object') return value;
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

/** In-memory Map-backed storage adapter for unit tests (clones on read/write). */
export function createMemoryStorage(): LibraryStorage {
  const map = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return map.has(key) ? cloneValue(map.get(key) as T) : undefined;
    },
    async set(key: string, value: unknown): Promise<void> {
      map.set(key, cloneValue(value));
    },
    async del(key: string): Promise<void> {
      map.delete(key);
    },
    async update<T>(key: string, updater: (prev: T | undefined) => T): Promise<void> {
      const prev = map.has(key) ? cloneValue(map.get(key) as T) : undefined;
      map.set(key, cloneValue(updater(prev)));
    },
    async keys(): Promise<IDBValidKey[]> {
      return Array.from(map.keys());
    },
  };
}

function sortMetas(list: CampaignMeta[]): CampaignMeta[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt);
}

function isCampaignLike(value: unknown): value is Campaign {
  return Boolean(
    value &&
      typeof value === 'object' &&
      Array.isArray((value as Partial<Campaign>).missions),
  );
}

export function metaFromCampaign(
  campaign: Campaign,
  prev?: CampaignMeta,
  coverThumb?: string,
  now = Date.now(),
): CampaignMeta {
  const author = (campaign.author ?? '').trim();
  const meta: CampaignMeta = {
    id: campaign.id,
    title: campaign.title ?? '',
    edition: campaign.edition ?? 'zombicide2e',
    missionCount: Array.isArray(campaign.missions) ? campaign.missions.length : 0,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  if (author) meta.author = author;
  if (coverThumb) meta.coverThumb = coverThumb;
  return meta;
}

export interface CampaignLibraryOptions {
  generateThumb?: (src: string | null | undefined) => Promise<string | undefined>;
  now?: () => number;
}

export function createCampaignLibrary(
  storage: LibraryStorage,
  options: CampaignLibraryOptions = {},
) {
  const makeThumb = options.generateThumb ?? generateCoverThumb;
  const now = options.now ?? (() => Date.now());

  async function listCampaigns(): Promise<CampaignMeta[]> {
    const raw = await storage.get<CampaignMeta[]>(INDEX_KEY);
    if (!Array.isArray(raw)) return [];
    return sortMetas(raw);
  }

  async function loadCampaignById(id: string): Promise<Campaign | null> {
    if (!id) return null;
    const body = await storage.get<Campaign>(campaignBodyKey(id));
    return isCampaignLike(body) ? body : null;
  }

  async function saveCampaign(campaign: Campaign): Promise<CampaignMeta> {
    const coverSrc = campaign.coverPage?.illustrationDataUrl ?? null;
    const coverThumb = await makeThumb(coverSrc);
    const body = { ...campaign };
    await storage.set(campaignBodyKey(body.id), body);

    const timestamp = now();
    let savedMeta = metaFromCampaign(body, undefined, coverThumb, timestamp);
    await storage.update<CampaignMeta[]>(INDEX_KEY, (prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const existing = list.find((m) => m.id === body.id);
      savedMeta = metaFromCampaign(body, existing, coverThumb, timestamp);
      const next = list.filter((m) => m.id !== body.id);
      next.push(savedMeta);
      return sortMetas(next);
    });

    return savedMeta;
  }

  async function deleteCampaign(id: string): Promise<void> {
    await storage.del(campaignBodyKey(id));
    await storage.update<CampaignMeta[]>(INDEX_KEY, (prev) => {
      if (!Array.isArray(prev)) return [];
      return prev.filter((m) => m.id !== id);
    });
  }

  async function duplicateCampaign(
    id: string,
    copySuffix: string,
  ): Promise<{ campaign: Campaign; meta: CampaignMeta } | null> {
    const source = await loadCampaignById(id);
    if (!source) return null;
    const copy = JSON.parse(JSON.stringify(source)) as Campaign;
    copy.id = nanoid();
    const baseTitle = (copy.title || 'Untitled').trim();
    copy.title = copySuffix ? `${baseTitle} ${copySuffix}`.trim() : baseTitle;
    const meta = await saveCampaign(copy);
    return { campaign: copy, meta };
  }

  async function renameCampaign(id: string, title: string): Promise<CampaignMeta | null> {
    const source = await loadCampaignById(id);
    if (!source) return null;
    const updated: Campaign = { ...source, title };
    return saveCampaign(updated);
  }

  async function getActiveId(): Promise<string | null> {
    const id = await storage.get<string>(ACTIVE_KEY);
    return typeof id === 'string' && id ? id : null;
  }

  async function setActiveId(id: string): Promise<void> {
    await storage.set(ACTIVE_KEY, id);
  }

  async function importCampaigns(
    campaigns: Campaign[],
    existingIds?: ReadonlySet<string>,
  ): Promise<{ saved: Campaign[]; metas: CampaignMeta[] }> {
    const usedIds = new Set<string>(
      existingIds ?? (await listCampaigns()).map((m) => m.id),
    );
    const saved: Campaign[] = [];
    const metas: CampaignMeta[] = [];

    for (const incoming of campaigns) {
      let id = typeof incoming.id === 'string' && incoming.id.trim() ? incoming.id.trim() : nanoid();
      if (usedIds.has(id)) id = nanoid();
      usedIds.add(id);

      const clone: Campaign = { ...incoming, id };
      const meta = await saveCampaign(clone);
      saved.push(clone);
      metas.push(meta);
    }

    return { saved, metas };
  }

  async function exportAllCampaigns(): Promise<Campaign[]> {
    const metas = await listCampaigns();
    const out: Campaign[] = [];
    for (const meta of metas) {
      const body = await loadCampaignById(meta.id);
      if (body) out.push(body);
    }
    return out;
  }

  async function migrateLegacyCampaign(): Promise<Campaign> {
    const index = await storage.get<CampaignMeta[]>(INDEX_KEY);

    if (index === undefined) {
      const legacy = await storage.get<Campaign>(LEGACY_STORAGE_KEY);
      if (isCampaignLike(legacy)) {
        const migrated: Campaign = {
          ...legacy,
          id: typeof legacy.id === 'string' && legacy.id.trim() ? legacy.id.trim() : nanoid(),
        };
        await saveCampaign(migrated);
        await setActiveId(migrated.id);
        // Keep legacy zombicide-campaign untouched as a read-only backup.
        return migrated;
      }

      const example = createExampleCampaign();
      await saveCampaign(example);
      await setActiveId(example.id);
      return example;
    }

    const activeId = await getActiveId();
    if (activeId) {
      const active = await loadCampaignById(activeId);
      if (active) {
        if (!Array.isArray(index) || !index.some((m) => m.id === active.id)) {
          await saveCampaign(active);
        }
        return active;
      }
    }

    const sorted = Array.isArray(index) ? sortMetas(index) : [];
    for (const meta of sorted) {
      const body = await loadCampaignById(meta.id);
      if (body) {
        await setActiveId(body.id);
        return body;
      }
    }

    const blank = createCampaign();
    await saveCampaign(blank);
    await setActiveId(blank.id);
    return blank;
  }

  return {
    listCampaigns,
    loadCampaignById,
    saveCampaign,
    deleteCampaign,
    duplicateCampaign,
    renameCampaign,
    getActiveId,
    setActiveId,
    importCampaigns,
    exportAllCampaigns,
    migrateLegacyCampaign,
  };
}

export type CampaignLibrary = ReturnType<typeof createCampaignLibrary>;

export const defaultCampaignLibrary = createCampaignLibrary(idbStorage, {
  generateThumb: generateCoverThumb,
});

export const listCampaigns = () => defaultCampaignLibrary.listCampaigns();
export const loadCampaignById = (id: string) => defaultCampaignLibrary.loadCampaignById(id);
export const saveCampaign = (campaign: Campaign) => defaultCampaignLibrary.saveCampaign(campaign);
export const deleteCampaign = (id: string) => defaultCampaignLibrary.deleteCampaign(id);
export const duplicateCampaign = (id: string, copySuffix: string) =>
  defaultCampaignLibrary.duplicateCampaign(id, copySuffix);
export const renameCampaign = (id: string, title: string) =>
  defaultCampaignLibrary.renameCampaign(id, title);
export const getActiveId = () => defaultCampaignLibrary.getActiveId();
export const setActiveId = (id: string) => defaultCampaignLibrary.setActiveId(id);
export const importCampaigns = (campaigns: Campaign[], existingIds?: ReadonlySet<string>) =>
  defaultCampaignLibrary.importCampaigns(campaigns, existingIds);
export const exportAllCampaigns = () => defaultCampaignLibrary.exportAllCampaigns();
export const migrateLegacyCampaign = () => defaultCampaignLibrary.migrateLegacyCampaign();
