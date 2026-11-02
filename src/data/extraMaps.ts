import type { ExtraMap, MapState, Mission } from './types';

/**
 * Additional maps of a mission (docs/architecture/extra-maps.md): `mission.map` is always the first/main map,
 * `mission.extraMaps` any further separate boards. `mapId` params across the app use `null`/`undefined` for the main map.
 */

const NO_EXTRA_MAPS: ExtraMap[] = [];

/** `mission.extraMaps ?? []` (tolerates old saves and hand-edited JSON). Stable empty array. */
export function missionExtraMaps(mission: Pick<Mission, 'extraMaps'>): ExtraMap[] {
  return Array.isArray(mission.extraMaps) ? mission.extraMaps : NO_EXTRA_MAPS;
}

/** The MapState a map id refers to; null/undefined = the main map. Unknown id -> undefined. */
export function mapById(mission: Mission, mapId?: string | null): MapState | undefined {
  if (mapId == null) return mission.map;
  return missionExtraMaps(mission).find((f) => f.id === mapId)?.map;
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
