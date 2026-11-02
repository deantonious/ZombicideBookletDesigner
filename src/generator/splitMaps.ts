import { nanoid } from 'nanoid';
import type { ExtraMap, PlacedTile, PlacedToken } from '../data/types';
import { doorSpots } from './doorSpots';
import { bigBoardSpawnBonus } from './placementStats';
import type { Rng } from './rng';
import { placeTokensDetailed, TOKEN_NAMES_USED, type TokenColor, type TokenPlan } from './tokenPlacer';

/**
 * Separate maps of a procedural mission (docs/architecture/extra-maps.md, mission-generator.md):
 * the group splits up and plays 2-3 full boards at the same time, with no connection or line of sight between them (like
 * the official WM30 "A New Dawn - Part IV"). Every draw uses `rng.fork('splitmaps')` sub-forks, so a mission without
 * separate maps is byte-identical to before.
 */

/** Caption of the main map when it is one of several separate maps. */
export const MAIN_MAP_LABEL = 'Map 1';

/** Minutes each extra separate map adds (more tiles, played in parallel). */
export const SPLIT_MAP_MINUTES = 15;
export const splitMapMinutes = (extraMaps: number) => SPLIT_MAP_MINUTES * extraMaps;

/** Does this mission get separate maps, and how many EXTRA ones (1 .. maxMaps - 1)? Own fork; no draw at share 0 / 1. */
export function drawSplitCount(rng: Rng, share: number, maxMaps: number): number {
  const sr = rng.fork('splitmaps');
  if (!(share > 0) || (share < 1 && !sr.fork('has').chance(share))) return 0;
  const extras = Math.max(1, Math.min(2, Math.round(maxMaps) - 1));
  return extras === 1 ? 1 : sr.fork('count').chance(0.5) ? 2 : 1;
}

/** Labels of the extra maps: "Map 2", "Map 3". */
export const splitMapLabels = (extraMaps: number): string[] => Array.from({ length: extraMaps }, (_, i) => `Map ${i + 2}`);

const isObjective = (t: PlacedToken) => /^Objective-/.test(t.tokenName);
const isRuleCarCar = (ids: string[]) => ids.some((id) => id === 'car-drive' || id === 'car-keys');

export interface SplitTokenInput {
  rng: Rng;
  mapTiles: PlacedTile[][];
  /** The main plan the winning attempt used. */
  plan: TokenPlan;
  mainTiles: PlacedTile[];
  /** Main-map tokens (the winning attempt's); objective tokens are shared out onto the other maps. */
  mainTokens: PlacedToken[];
  ruleIds: string[];
}

/**
 * Place the tokens of every extra map and share the main map's Objective tokens out over all maps (round-robin, the main
 * map takes the first). Each extra map gets its own Survivor Starting Zone and Starting Spawn (normal placement), 1+
 * coloured spawns scaled by size, an Exit when the mission has one, Closed doors when it uses doors and a car when the
 * main plan has cars. A map that ends up with no Objective gets a Supply Crate (when the mission has loot at all).
 * Coloured spawns the rule text names are never reused (generic Red there).
 */
export function placeSplitTokens(input: SplitTokenInput): { mainTokens: PlacedToken[]; maps: ExtraMap[] } {
  const { rng, mapTiles, plan } = input;
  const total = mapTiles.length + 1;
  const sr = rng.fork('splitmaps');
  let main = [...input.mainTokens];

  // Share the Objective tokens out, colour by colour so each colour spreads over the maps.
  const objs = main.filter(isObjective).sort((a, b) => a.tokenName.localeCompare(b.tokenName) || a.order - b.order);
  const perMap: { color: TokenColor; count: number }[][] = Array.from({ length: total }, () => []);
  let k = 0;
  for (const t of objs) {
    const mapIdx = k++ % total;
    if (mapIdx === 0) continue; // stays on the main map
    main = main.filter((x) => x !== t);
    const color = t.tokenName.replace('Objective-', '') as TokenColor;
    const slot = perMap[mapIdx].find((o) => o.color === color);
    if (slot) slot.count++;
    else perMap[mapIdx].push({ color, count: 1 });
  }

  // A map left without an Objective gets a Supply Crate, unless the mission has no Objective / Crate token at all.
  const hasLoot = input.mainTokens.some((t) => isObjective(t) || t.tokenName === TOKEN_NAMES_USED.crate);
  const reserved = (plan.spawnColors ?? []).filter((c) => c !== 'Red');
  const maps: ExtraMap[] = [];
  mapTiles.forEach((tiles, i) => {
    const mr = sr.fork(`tokens-${i}`);
    const objectives = perMap[i + 1];
    // Scaled by size from the main map's calibrated count (no big-board bonus), then that map's own big-board bonus.
    const baseSpawns = Math.max(1, plan.spawns - bigBoardSpawnBonus(input.mainTiles.length));
    const spawns = Math.max(1, Math.min(baseSpawns, Math.round((baseSpawns * tiles.length) / Math.max(1, input.mainTiles.length)) || 1)) + bigBoardSpawnBonus(tiles.length);
    const mapPlan: TokenPlan = {
      spawns,
      objectives,
      exit: plan.exit,
      crates: objectives.length === 0 && hasLoot ? 1 : 0,
      cars: plan.cars > 0 && !isRuleCarCar(input.ruleIds) ? 1 : 0,
      doors: plan.doors && doorSpots(tiles).length >= 2,
    };
    // A map needs its Survivor Starting Zone and Starting Spawn: retry the placement a few times when one is missing.
    let tokens: PlacedToken[] = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      // Few street mouths: later tries drop a coloured spawn so the Exit and the Starting Spawn still fit.
      const report = placeTokensDetailed(tiles, { ...mapPlan, spawns: Math.max(1, mapPlan.spawns - Math.floor(attempt / 2)) }, mr.fork(`place-${attempt}`));
      tokens = report.tokens;
      if (!report.shortfalls.some((x) => x === 'start zone' || x === 'starting spawn' || x === 'exit')) break;
    }
    tokens = tokens.map((t) =>
      /^Spawn-(Blue|Green)$/.test(t.tokenName) && (reserved as string[]).includes(t.tokenName.replace('Spawn-', ''))
        ? { ...t, tokenName: TOKEN_NAMES_USED.spawn('Red') }
        : t,
    );
    maps.push({ id: nanoid(), label: splitMapLabels(mapTiles.length)[i], map: { tiles, tokens } });
  });
  main.sort((a, b) => a.order - b.order).forEach((t, i) => (t.order = i));
  return { mainTokens: main, maps };
}

/** English "Split Up" special rule. `survivors` is the group size from the settings. */
export function splitRule(mapCount: number, survivors: number, hasExit: boolean): { title: string; description: string } {
  const names = Array.from({ length: mapCount }, (_, i) => `Map ${i + 1}`);
  const list = names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const each = Math.floor(survivors / mapCount);
  const rest = survivors % mapCount;
  const placement =
    rest === 0
      ? `Place ${each} Survivor${each === 1 ? '' : 's'} in the Survivor Starting Zone of each map.`
      : `Place ${each} Survivor${each === 1 ? '' : 's'} in the Survivor Starting Zone of each map; the players choose where the other ${rest === 1 ? 'one goes' : `${rest} go`}.`;
  return {
    title: 'Split Up',
    description:
      `The game is played on ${mapCount} separate maps (${list}) with no connection or line of sight between them: nothing and nobody ever moves from one to another, and Survivors on different maps cannot trade. ` +
      `${placement} Every map has its own Spawn zones and Starting Spawn, and all maps are played together in the same Rounds. ` +
      'Objectives and Supply Crates are spread over the maps: Survivors can only take what lies on their own map. ' +
      (hasExit ? 'Each map has its own Exit zone: Survivors escape through the Exit of the map they are on. ' : '') +
      'The mission is won only when the objectives are completed on every map.',
  };
}

/** Objective text with the clause that makes it work across separate maps (English). */
export function splitObjectiveText(text: string, tags: string[]): string {
  if (tags.includes('spawn')) return text; // the named coloured Spawn zone exists once, on one map
  if (tags.includes('exit')) return `${text} Each map has its own Exit zone: Survivors escape through the Exit of their own map.`;
  if (tags.includes('clear')) return `${text} Do this on every map.`;
  if (tags.includes('kill') && !tags.includes('boss')) return `${text} Count the Zombies killed on all maps together.`;
  if (tags.includes('collect') || tags.includes('crate')) return `${text} They are spread over the maps: each map holds some.`;
  return text;
}
