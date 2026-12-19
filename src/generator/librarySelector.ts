import { nanoid } from 'nanoid';
import { defaultTokenScale } from '../data/assetManifest';
import { createMission, createNumberedCard, createObjective, createSpecialRule } from '../data/factories';
import type { LibraryExtraMap, LibraryMission, LibrarySource, LibraryTile, LibraryToken } from '../data/missionLibrary/types';
import type { ExtraMap, MapState, Mission } from '../data/types';

/** Library sources the wizard and the Mission Library modal offer (never 'fanmade'). */
export const OFFERED_SOURCES: LibrarySource[] = ['wm', 'kvm', 'kvmgn', 'dd', 'udo', 'classic'];

/** The subset of generator settings the library filter reads. */
export interface LibraryFilter {
  ownedExpansions: string[];
  sources: LibrarySource[];
  includeTags: string[];
  excludeTags: string[];
  /** Wizard survivor count (not a filter: other group sizes stay eligible but rank lower, see `groupSizeDistance`). */
  survivors: number;
  minMinutes: number;
  maxMinutes: number;
  mapReadyOnly: boolean;
  /** Missions that use any of these tiles are dropped. */
  forceExcludeTiles?: string[];
}

/**
 * Missions the user could actually play: every required material owned,
 * allowed source, tags (include = any-of when non-empty, exclude = none-of),
 * duration range overlapping [minMinutes, maxMinutes], and optionally map-ready only.
 */
export function filterLibrary(lib: LibraryMission[], s: LibraryFilter): LibraryMission[] {
  const owned = new Set(s.ownedExpansions);
  const sources = new Set(s.sources);
  const excludedTiles = new Set(s.forceExcludeTiles ?? []);
  return lib.filter((m) => {
    if (!m.materials.every((x) => owned.has(x))) return false;
    if (!sources.has(m.source)) return false;
    if (s.includeTags.length > 0 && !s.includeTags.some((t) => m.tags.includes(t))) return false;
    if (s.excludeTags.some((t) => m.tags.includes(t))) return false;
    if (m.durationMax < s.minMinutes || m.durationMin > s.maxMinutes) return false;
    if (s.mapReadyOnly && !m.mapReady) return false;
    if (excludedTiles.size > 0 && [...m.tiles, ...(m.extraMaps ?? []).flatMap((e) => e.tiles)].some((t) => excludedTiles.has(t.tileName))) return false;
    return true;
  });
}

export interface LibraryToMissionOptions {
  /** Import the tokens detected on the printed map (spawns, start, exit, doors, some objectives). Default false. */
  includeTokens?: boolean;
}

/**
 * Not used for the mission description any more (provenance lives in `Mission.source`); kept for a future display.
 * `Source: WM12 - by Author`, or for adapted missions a compact line without the (very long, unbreakable) sheet URL, e.g.
 * `Source: UDO-06 v1 - adapted from Udo's 3D World Zombicide Mission Generator (Hall of Fame sheet 20250414035859543759)`.
 * The full URL stays in `lm.reference.url`.
 */
export function librarySourceLine(lm: LibraryMission): string {
  if (lm.reference) {
    const sheet = /_(\d{8,})\.\w+$/.exec(lm.reference.url)?.[1];
    const from = lm.author ?? 'the original sheet';
    return `Source: ${lm.code} - adapted from ${from}${sheet ? ` (Hall of Fame sheet ${sheet})` : ''}`;
  }
  return `Source: ${lm.code}${lm.author ? ` - by ${lm.author}` : ''}`;
}

/** Convert a curated library mission into an editable Mission (tokens are left empty unless `includeTokens`). */
export function libraryMissionToMission(lm: LibraryMission, wizardSurvivors?: number, options: LibraryToMissionOptions = {}): Mission {
  const desired = wizardSurvivors ?? (lm.survivors ? lm.survivors.min : 4);
  const survivors = lm.survivors ? Math.min(lm.survivors.max, Math.max(lm.survivors.min, desired)) : desired;
  return createMission({
    name: lm.title,
    difficulty: lm.difficulty,
    survivors,
    duration: Math.round((lm.durationMin + lm.durationMax) / 2),
    description: lm.intro,
    // Provenance is stored, not printed (see docs/architecture/data-model.md).
    source: {
      libraryId: lm.id,
      code: lm.code,
      ...(lm.author ? { author: lm.author } : {}),
      ...(lm.reference ? { reference: { ...lm.reference } } : {}),
    },
    objectives: lm.objectives.map((text) => createObjective({ text })),
    specialRules: lm.specialRules.map((r) => createSpecialRule({ title: r.title, description: r.description })),
    objectivesOrdered: lm.objectivesOrdered,
    ...(lm.objectiveCards?.length ? { objectiveCards: lm.objectiveCards.map((c) => createNumberedCard({ story: c.story, text: c.text })) } : {}),
    ...(lm.notes?.length ? { notes: lm.notes.map((c) => createNumberedCard({ story: c.story, text: c.text })) } : {}),
    map: libraryMapState(lm.tiles, lm.tokens, !!options.includeTokens),
    // Second printed map(s): separate boards, see docs/architecture/extra-maps.md.
    ...(lm.extraMaps?.length
      ? {
          extraMaps: lm.extraMaps.map((e) => libraryExtraMap(e, !!options.includeTokens)),
          ...(lm.mapLabel ? { mapLabel: lm.mapLabel } : {}),
        }
      : {}),
  });
}

function libraryMapState(tiles: LibraryTile[], tokens: LibraryToken[] | undefined, includeTokens: boolean): MapState {
  return {
    tiles: tiles.map((t) => ({ id: nanoid(), tileName: t.tileName, gridX: t.gridX, gridY: t.gridY, rotation: t.rotation })),
    tokens: includeTokens
      ? (tokens ?? []).map((t, order) => ({
          id: nanoid(),
          tokenName: t.tokenName,
          x: t.x,
          y: t.y,
          rotation: t.rotation,
          scale: t.scale ?? defaultTokenScale(t.tokenName),
          order,
        }))
      : [],
  };
}

function libraryExtraMap(e: LibraryExtraMap, includeTokens: boolean): ExtraMap {
  return { id: nanoid(), label: e.label, map: libraryMapState(e.tiles, e.tokens, includeTokens) };
}
