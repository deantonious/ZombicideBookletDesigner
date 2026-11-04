import type { ExtraMap, LegendPosition, MapState, Mission, MissionLayoutOverrides } from './types';

/**
 * Additional maps of a mission (docs/architecture/extra-maps.md): `mission.map` is always the first/main map,
 * `mission.extraMaps` any further separate boards. `mapId` params across the app use `null`/`undefined` for the main map.
 */

const NO_EXTRA_MAPS: ExtraMap[] = [];

/** `mission.extraMaps ?? []` (tolerates old saves and hand-edited JSON). Stable empty array. */
export function missionExtraMaps(mission: Pick<Mission, 'extraMaps'>): ExtraMap[] {
  return Array.isArray(mission.extraMaps) ? mission.extraMaps : NO_EXTRA_MAPS;
}

/**
 * Is the caption (map name) of a map shown? `undefined` = auto: the main map is captioned only when the mission has
 * extra maps, an extra map always is; `true` = always (even on a single-map mission); `false` = hidden.
 * `mapId` null/undefined = the main map; an unknown id -> false.
 */
export function mapCaptionVisible(
  mission: Pick<Mission, 'extraMaps' | 'mapLabelVisible'>,
  mapId?: string | null,
): boolean {
  if (mapId == null) return mission.mapLabelVisible ?? missionExtraMaps(mission).length > 0;
  const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
  return extra ? (extra.labelVisible ?? true) : false;
}

/**
 * Is the legend of a map shown? `undefined` = shown. `mapId` null/undefined = the main map (`mission.legendEnabled`),
 * otherwise that extra map's own `legendEnabled`; an unknown id -> true.
 */
export function mapLegendEnabled(
  mission: Pick<Mission, 'extraMaps' | 'legendEnabled'>,
  mapId?: string | null,
): boolean {
  if (mapId == null) return mission.legendEnabled ?? true;
  const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
  return extra ? (extra.legendEnabled ?? true) : true;
}

/** Is the required-tiles diagram of a map shown? Same rules as `mapLegendEnabled` (main = `mission.diagramEnabled`). */
export function mapDiagramEnabled(
  mission: Pick<Mission, 'extraMaps' | 'diagramEnabled'>,
  mapId?: string | null,
): boolean {
  if (mapId == null) return mission.diagramEnabled ?? true;
  const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
  return extra ? (extra.diagramEnabled ?? true) : true;
}

/** The MapState a map id refers to; null/undefined = the main map. Unknown id -> undefined. */
export function mapById(mission: Mission, mapId?: string | null): MapState | undefined {
  if (mapId == null) return mission.map;
  return missionExtraMaps(mission).find((f) => f.id === mapId)?.map;
}

/**
 * The layout overrides + legend side a map uses: the mission's own for the main map, the extra map's for an extra.
 * Unknown id -> empty defaults. Read-only view: the objects may be the live ones (or fresh empties), don't mutate.
 */
export function layoutTarget(
  mission: Pick<Mission, 'layout' | 'legendPosition' | 'extraMaps'>,
  mapId?: string | null,
): { layout: MissionLayoutOverrides; legendPosition: LegendPosition } {
  if (mapId == null) return { layout: mission.layout ?? {}, legendPosition: mission.legendPosition ?? 'auto' };
  const extra = missionExtraMaps(mission).find((f) => f.id === mapId);
  return { layout: extra?.layout ?? {}, legendPosition: extra?.legendPosition ?? 'auto' };
}

export interface MapRef {
  /** null for the main map. */
  id: string | null;
  /** Explicit label ('' when none set; callers fall back to a translated "Map N"). */
  label: string;
  map: MapState;
}

/** Main map first, then the extras in print order. */
export function missionMaps(mission: Mission): MapRef[] {
  return [
    { id: null, label: mission.mapLabel ?? '', map: mission.map },
    ...missionExtraMaps(mission).map((f) => ({ id: f.id, label: f.label, map: f.map })),
  ];
}

/** Deep copy of an extra-maps list with fresh ids (for duplicating a mission). Drops the legacy `kind` field. */
export function cloneExtraMaps(extraMaps: ExtraMap[] | undefined, newId: () => string): ExtraMap[] | undefined {
  if (!extraMaps || extraMaps.length === 0) return undefined;
  return extraMaps.map((f) => {
    const { kind: _legacyKind, ...rest } = structuredClone(f) as ExtraMap & { kind?: unknown };
    return { ...rest, id: newId() };
  });
}

/** Booklet sheets one mission prints as: text page + optional main-map page + one per extra map. */
export function missionPageCount(mission: Pick<Mission, 'extraMaps'>, mainMapOnOwnPage: boolean): number {
  return 1 + (mainMapOnOwnPage ? 1 : 0) + missionExtraMaps(mission).length;
}
