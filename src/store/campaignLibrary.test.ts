import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCampaign, createMission } from '../data/factories';
import {
  campaignBodyKey,
  createCampaignLibrary,
  createMemoryStorage,
  INDEX_KEY,
  LEGACY_STORAGE_KEY,
  type CampaignLibrary,
  type LibraryStorage,
} from './campaignLibrary';
import { useCampaignStore } from './campaignStore';
import {
  createAndSwitchCampaign,
  deleteCampaignFromLibrary,
  renameCampaignInLibrary,
  switchCampaign,
} from './campaignSwitch';
import { useDialogStore } from './dialogStore';
import {
  CampaignImportError,
  parseCampaignImportJson,
  serializeCampaignLibrary,
} from './importExport';
import {
  configurePersistenceLibrary,
  flushAutosave,
  resetPersistenceStateForTests,
  startAutosave,
} from './persistence';

function makeClock(start = 1000, step = 100) {
  let t = start;
  return () => {
    const val = t;
    t += step;
    return val;
  };
}

function makeLib(storage: LibraryStorage = createMemoryStorage(), now = makeClock()) {
  return {
    storage,
    lib: createCampaignLibrary(storage, {
      now,
      generateThumb: async (src) => (src ? 'data:image/jpeg;base64,thumb' : undefined),
    }),
  };
}

describe('campaignLibrary', () => {
  it('saves, lists sorted by updatedAt desc, loads, and updates meta on edits', async () => {
    const { lib } = makeLib();
    const first = createCampaign({ id: 'c1', title: 'Alpha', author: 'Alice', missions: [createMission()] });
    const second = createCampaign({ id: 'c2', title: 'Beta', missions: [] });

    const meta1 = await lib.saveCampaign(first);
    expect(meta1).toMatchObject({
      id: 'c1',
      title: 'Alpha',
      author: 'Alice',
      missionCount: 1,
    });
    expect(meta1.createdAt).toBe(meta1.updatedAt);

    await lib.saveCampaign(second);
    let list = await lib.listCampaigns();
    expect(list.map((m) => m.id)).toEqual(['c2', 'c1']);

    const edited = {
      ...first,
      title: 'Alpha Revised',
      missions: [...first.missions, createMission()],
    };
    const meta1b = await lib.saveCampaign(edited);
    expect(meta1b.createdAt).toBe(meta1.createdAt);
    expect(meta1b.updatedAt).toBeGreaterThan(meta1.updatedAt);
    expect(meta1b.title).toBe('Alpha Revised');
    expect(meta1b.missionCount).toBe(2);

    list = await lib.listCampaigns();
    expect(list.map((m) => m.id)).toEqual(['c1', 'c2']);

    const loaded = await lib.loadCampaignById('c1');
    expect(loaded?.title).toBe('Alpha Revised');
    expect(loaded?.missions).toHaveLength(2);
  });

  it('deletes both the campaign body and its index entry', async () => {
    const { storage, lib } = makeLib();
    const c = createCampaign({ id: 'del-me', title: 'Doomed' });
    await lib.saveCampaign(c);
    expect(await storage.get(campaignBodyKey('del-me'))).toBeDefined();

    await lib.deleteCampaign('del-me');
    expect(await storage.get(campaignBodyKey('del-me'))).toBeUndefined();
    expect(await lib.loadCampaignById('del-me')).toBeNull();
    expect(await lib.listCampaigns()).toEqual([]);
  });

  it('duplicates as a deep copy with a new id and localized copy suffix', async () => {
    const { lib } = makeLib();
    const orig = createCampaign({
      id: 'orig',
      title: 'Main',
      missions: [createMission({ name: 'M1' })],
    });
    await lib.saveCampaign(orig);

    const dup = await lib.duplicateCampaign('orig', '(copy)');
    expect(dup).not.toBeNull();
    expect(dup!.campaign.id).not.toBe('orig');
    expect(dup!.campaign.title).toBe('Main (copy)');
    expect(dup!.meta.title).toBe('Main (copy)');

    dup!.campaign.missions[0].name = 'Changed';
    await lib.saveCampaign(dup!.campaign);

    const reloadedOrig = await lib.loadCampaignById('orig');
    expect(reloadedOrig?.missions[0].name).toBe('M1');
  });

  it('renames a campaign in both the body and index', async () => {
    const { lib } = makeLib();
    const c = createCampaign({ id: 'ren', title: 'Old Name' });
    await lib.saveCampaign(c);

    const meta = await lib.renameCampaign('ren', 'New Name');
    expect(meta?.title).toBe('New Name');
    expect((await lib.loadCampaignById('ren'))?.title).toBe('New Name');
    expect((await lib.listCampaigns())[0].title).toBe('New Name');
  });

  it('regenerates ids on import collisions (existing and intra-batch)', async () => {
    const { lib } = makeLib();
    await lib.saveCampaign(createCampaign({ id: 'dup-id', title: 'Existing' }));

    const incoming = [
      createCampaign({ id: 'dup-id', title: 'Imported 1' }),
      createCampaign({ id: 'fresh-id', title: 'Imported 2' }),
      createCampaign({ id: 'fresh-id', title: 'Imported 3' }),
    ];
    const { saved } = await lib.importCampaigns(incoming);
    const ids = saved.map((c) => c.id);
    expect(ids[0]).not.toBe('dup-id');
    expect(new Set(ids).size).toBe(3);
    expect((await lib.listCampaigns()).map((m) => m.title).sort()).toEqual([
      'Existing',
      'Imported 1',
      'Imported 2',
      'Imported 3',
    ]);
  });

  it('round-trips library backup envelopes and rejects unsupported versions', () => {
    const c1 = createCampaign({ id: 'b1', title: 'One' });
    const c2 = createCampaign({ id: 'b2', title: 'Two' });
    const json = serializeCampaignLibrary([c1, c2]);
    const parsed = parseCampaignImportJson(JSON.parse(json));
    expect(parsed.map((c) => c.title)).toEqual(['One', 'Two']);

    const single = parseCampaignImportJson(JSON.parse(JSON.stringify(c1)));
    expect(single).toHaveLength(1);
    expect(single[0].id).toBe('b1');

    expect(() =>
      parseCampaignImportJson({ kind: 'zc-campaign-library', version: 99, campaigns: [] }),
    ).toThrow(CampaignImportError);
  });

  describe('migration', () => {
    it('migrates legacy single save and keeps zombicide-campaign intact as backup', async () => {
      const storage = createMemoryStorage();
      const legacy = createCampaign({ id: 'legacy-1', title: 'My Old Campaign' });
      await storage.set(LEGACY_STORAGE_KEY, legacy);

      const { lib } = makeLib(storage);
      const active = await lib.migrateLegacyCampaign();
      expect(active.id).toBe('legacy-1');
      expect(active.title).toBe('My Old Campaign');
      expect(await lib.getActiveId()).toBe('legacy-1');
      expect(await lib.listCampaigns()).toHaveLength(1);
      // Read-only backup must still be present untouched.
      expect(await storage.get(LEGACY_STORAGE_KEY)).toEqual(legacy);
    });

    it('seeds the example campaign on first launch when storage is empty', async () => {
      const { lib } = makeLib();
      const first = await lib.migrateLegacyCampaign();
      expect(first.missions.length).toBeGreaterThan(0);
      expect(await lib.getActiveId()).toBe(first.id);
      expect(await lib.listCampaigns()).toHaveLength(1);
    });

    it('recovers from a dangling active id by opening the most recent remaining campaign', async () => {
      const { lib } = makeLib();
      await lib.saveCampaign(createCampaign({ id: 'old', title: 'Old' }));
      await lib.saveCampaign(createCampaign({ id: 'newest', title: 'Newest' }));
      await lib.setActiveId('deleted-id');

      const opened = await lib.migrateLegacyCampaign();
      expect(opened.id).toBe('newest');
      expect(await lib.getActiveId()).toBe('newest');
    });

    it('creates a blank campaign when the index exists but is empty', async () => {
      const storage = createMemoryStorage();
      await storage.set(INDEX_KEY, []);
      const { lib } = makeLib(storage);

      const opened = await lib.migrateLegacyCampaign();
      expect(opened.missions).toEqual([]);
      expect(await lib.getActiveId()).toBe(opened.id);
      expect(await lib.listCampaigns()).toHaveLength(1);
    });
  });
});

describe('persistence autosave and switching', () => {
  let lib: CampaignLibrary;

  beforeEach(() => {
    vi.useFakeTimers();
    resetPersistenceStateForTests();
    useDialogStore.setState({ pending: null });
    const created = makeLib();
    lib = created.lib;
    configurePersistenceLibrary(lib);
  });

  afterEach(() => {
    resetPersistenceStateForTests();
    vi.useRealTimers();
  });

  it('flushes a pending debounced edit immediately before switching campaigns', async () => {
    const a = createCampaign({ id: 'a', title: 'Campaign A', missions: [createMission({ id: 'ma', name: 'Original' })] });
    const b = createCampaign({ id: 'b', title: 'Campaign B' });
    await lib.saveCampaign(a);
    await lib.saveCampaign(b);
    await lib.setActiveId('a');
    useCampaignStore.getState().loadCampaign(a);
    startAutosave(500);

    // Edit mission title and switch BEFORE the 500ms debounce timer fires.
    useCampaignStore.getState().updateMissionMeta('ma', { name: 'Edited Fast' });
    expect((await lib.loadCampaignById('a'))?.missions[0].name).toBe('Original');

    await switchCampaign('b');
    expect(useCampaignStore.getState().campaign.id).toBe('b');
    expect((await lib.loadCampaignById('a'))?.missions[0].name).toBe('Edited Fast');

    await switchCampaign('a');
    expect(useCampaignStore.getState().campaign.missions[0].name).toBe('Edited Fast');
  });

  it('does not trigger autosave on pure UI selection or scrollspy changes', async () => {
    const c = createCampaign({ id: 'ui', title: 'UI Test', missions: [createMission({ id: 'm1' })] });
    await lib.saveCampaign(c);
    const before = (await lib.listCampaigns())[0].updatedAt;
    useCampaignStore.getState().loadCampaign(c);
    startAutosave(500);

    useCampaignStore.getState().selectMission('m1');
    useCampaignStore.getState().setActiveMissionId('m1');
    await vi.advanceTimersByTimeAsync(1000);
    await flushAutosave();

    const after = (await lib.listCampaigns())[0].updatedAt;
    expect(after).toBe(before);
  });

  it('flushes before deleting the active campaign so the timer cannot resurrect it', async () => {
    const a = createCampaign({ id: 'a', title: 'A' });
    const b = createCampaign({ id: 'b', title: 'B' });
    await lib.saveCampaign(a);
    await lib.saveCampaign(b);
    useCampaignStore.getState().loadCampaign(b);
    startAutosave(500);

    // Queue a debounced edit on active campaign B, then delete B immediately.
    useCampaignStore.getState().updateCampaignMeta({ title: 'B edited' });
    const res = await deleteCampaignFromLibrary('b');
    expect(res.switchedTo?.id).toBe('a');
    expect(useCampaignStore.getState().campaign.id).toBe('a');

    // Even after the original debounce window elapses, B must stay deleted.
    await vi.advanceTimersByTimeAsync(1000);
    await flushAutosave();
    expect(await lib.loadCampaignById('b')).toBeNull();
    expect((await lib.listCampaigns()).map((m) => m.id)).toEqual(['a']);
  });

  it('creates a blank campaign when deleting the last remaining campaign', async () => {
    const only = await createAndSwitchCampaign(createCampaign({ id: 'only', title: 'Only' }));
    expect(only.id).toBe('only');
    const res = await deleteCampaignFromLibrary('only');
    expect(res.switchedTo).toBeDefined();
    expect(res.switchedTo!.id).not.toBe('only');
    expect(await lib.listCampaigns()).toHaveLength(1);
    expect(useCampaignStore.getState().campaign.id).toBe(res.switchedTo!.id);
  });

  it('renames the active campaign through the store and flushes to the library', async () => {
    const a = await createAndSwitchCampaign(createCampaign({ id: 'a', title: 'Old' }));
    startAutosave(500);
    const meta = await renameCampaignInLibrary(a.id, 'Renamed');
    expect(meta?.title).toBe('Renamed');
    expect(useCampaignStore.getState().campaign.title).toBe('Renamed');
    expect((await lib.loadCampaignById(a.id))?.title).toBe('Renamed');
  });

  it('alerts at most once per session on QuotaExceededError', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const quotaErr = new Error('Storage full');
    quotaErr.name = 'QuotaExceededError';
    const failingLib: CampaignLibrary = {
      ...lib,
      saveCampaign: async () => {
        throw quotaErr;
      },
    };
    configurePersistenceLibrary(failingLib);
    useCampaignStore.getState().loadCampaign(createCampaign({ id: 'q1', title: 'Full' }));
    startAutosave(100);

    useCampaignStore.getState().updateCampaignMeta({ title: 'Edit 1' });
    await flushAutosave();
    const firstPending = useDialogStore.getState().pending;
    expect(firstPending?.kind).toBe('alert');
    useDialogStore.getState().respondAlert();

    useCampaignStore.getState().updateCampaignMeta({ title: 'Edit 2' });
    await flushAutosave();
    expect(useDialogStore.getState().pending).toBeNull();
    errorSpy.mockRestore();
  });
});
