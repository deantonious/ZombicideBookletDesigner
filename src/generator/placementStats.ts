/**
 * Token placement rules measured on the official missions' printed maps
 * (58 map-ready missions, 59 boards, 509 detected tokens). Numbers come from
 * `scripts/missions/analysis-tokens.md` (regenerate with
 * `ZCB_ANALYSIS=1 npx vitest run src/generator/__analysis__`). Hand-written, no
 * runtime dependency on the library. Distances are Manhattan distances in 3x3
 * zone cells (1/3 tile) across a board.
 */
export const PLACEMENT_RULES = {
  /** "Spawns" section: Red/Blue/Green spawn tokens per board (excluding the starting spawn), 55 boards. */
  spawns: {
    /** Avg 2.2 (4 tiles, n=21), 2.5 (6 tiles, n=22), 2.3 (9 tiles, n=6): nearly flat, range 1-5. */
    perBoard: { min: 1, avg: 2.3, max: 4 },
    /** Colour mix of Red/Blue/Green spawns: 70% / 15% / 15%. */
    colourWeights: { 'Spawn-Red': 0.7, 'Spawn-Blue': 0.15, 'Spawn-Green': 0.15 },
    /** One Spawn-StartingSpawn per board (53 of 55 boards). */
    startingSpawnPerBoard: 1,
    /** 93% of spawns sit on the board edge (the rest are inside the board). */
    onEdgeProb: 0.93,
    /** 88-96% on street cells (street 88%, room 12% for Spawn-Red). */
    streetProb: 0.9,
    /** 65% of edge spawns lie within 48 px of a `boardEdgeMouths` street mouth (avg gap 22 px); rest use the board side. */
    atMouthProb: 0.65,
    /** Distinct board edges used per board: 1 edge 5%, 2 edges 31%, 3 edges 40%, 4 edges 20% - spread them. */
    distinctEdgesWeights: { 1: 0.05, 2: 0.31, 3: 0.4, 4: 0.2 },
    /** Distance between any two spawns: min 1 / avg 6.5 / max 12 -> avoid stacking, no hard far-apart rule. */
    minSpawnSpawnDistance: 1,
    avgSpawnSpawnDistance: 6.5,
  },
  /** "Survivor Starting Zone" section (61 tokens). */
  startZone: {
    /** street 89%, room 8%, open ground 2%. Official starts are almost always outdoors. */
    cellKindWeights: { street: 0.9, room: 0.08, open: 0.02 },
    /** Only 48% on a board edge: the start is free to sit mid-board. */
    onEdgeProb: 0.48,
    /** Start -> nearest spawn token: min 0 / avg 2.3 / max 5 zones; start -> StartingSpawn avg 4 (max 10). Spawns are NOT far from the start. */
    nearestSpawnDistance: { min: 0, avg: 2.3, max: 5 },
    /** Never force a large minimum distance start -> spawn; officials do not. */
    minStartSpawnDistance: 0,
    /** Starts per board: 1 in 85% of boards. */
    perBoard: 1,
  },
  /** "Exit" section (38 exits, 35 missions; 60% of boards with spawns have exactly one exit). */
  exit: {
    /** Missions with an exit: ~64% (many missions end by objective). */
    presentProb: 0.64,
    onEdgeProb: 0.92,
    streetProb: 0.87,
    /** Start -> exit distance: min 0 / avg 5.5 / max 11 zones; exit on the opposite edge only 8%, same edge 8%: edge relation is not constrained. */
    startDistance: { min: 0, avg: 5.5, max: 11 },
    minStartExitDistance: 0,
    /** Exit -> nearest spawn: min 0 / avg 2.9 / max 11: the exit is routinely next to a spawn. */
    nearestSpawnDistance: { min: 0, avg: 2.9, max: 11 },
  },
  /** "Doors" section (138 closed doors, 34 of 58 missions have any). */
  doors: {
    /** 34/58 missions (59%) have at least one detected door, 24/58 have none; per board with doors avg 3.7 (1-12). */
    missionWithDoorsProb: 0.59,
    perBoardWithDoors: { min: 1, avg: 3.7, max: 12 },
    /** Colour mix: Red 75%, Green 13%, Blue 11%. Coloured doors: 1-2 per mission, always with a matching coloured objective. */
    colourWeights: { 'Door-Closed-Red': 0.75, 'Door-Closed-Green': 0.13, 'Door-Closed-Blue': 0.11 },
    /**
     * Exterior / interior split of the official door tokens (3x3 cells either side of the wall, `analysis-tokens.md`
     * "Doors"): CLOSED tokens 93 interior (room|room) / 42 exterior (room|outside) / 3 outside|outside; OPEN tokens 29
     * exterior / 0 interior. So Open-door tokens are exterior only, exactly the rule: an exterior door is closed by
     * default and an Open token opens it; an interior one is open by default and a Closed token closes it.
     * Red closed: 86 interior / 16 exterior. Blue+Green closed: 26 exterior / 7 interior (+2 outside|outside).
     * The generator follows the rule strictly: NEUTRAL (Red) Closed tokens only on interior doorways (the 16 Red exterior
     * ones are redundant under the rule), Open tokens only on exterior ones, key doors mostly exterior.
     */
    split: { closedInterior: 93, closedExterior: 42, openExterior: 29, openInterior: 0, redInterior: 86, redExterior: 16, colouredExterior: 26, colouredInterior: 7 },
    /** Per-doorway weights for a coloured (Blue/Green) key door: building entrances 79%, interior 21%. */
    colouredSides: { exterior: 0.79, interior: 0.21 },
    /** Only 56% of buildings have a door; door-bearing buildings have 1-5 (avg 2): 1 -> 39%, 2 -> 37%, 3 -> 9%, 4 -> 13%, 5 -> 3%. */
    buildingWithDoorProb: 0.56,
    doorsPerDoorBuilding: { min: 1, avg: 2, max: 5 },
    /** Door rotation = wall axis in 98% of cases: horizontal wall (between rows) -> 0/180, vertical wall -> 90/270. */
    alignToWall: true,
    /** Only 20% of doors lie on the board edge. */
    onEdgeProb: 0.2,
  },
  /** "Objectives and crates" section: LOW confidence (art-drawn objectives are missed), only 8 missions with Objective-Red. */
  objectives: {
    /** 100% of Objective-Red/Blue and 88% of Objective-Green, 80% of crates are in rooms. */
    inRoomsProb: 0.95,
    /** Objective-Red per mission with any: min 3 / avg 5 / max 9; ~1 token per building (33 buildings for 40 tokens). */
    redPerMission: { min: 3, avg: 5, max: 9 },
    distinctBuildings: true,
    /** Start -> objective: min 1 / avg 4.5 / max 11 zones. */
    startDistance: { min: 1, avg: 4.5, max: 11 },
  },
} as const;

/**
 * Balance model (Phase 5). Measured on the 58 map-ready official missions (detected tokens) and
 * the 82 library texts, from `src/generator/__analysis__/balance-stats.md`
 * (`ZCB_ANALYSIS=1 npx vitest run src/generator/__analysis__`). Hand-copied, no runtime dependency
 * on the library.
 *
 * What the data says (and does not): the library is almost all medium (33) and hard (47) - only 2
 * missions are labelled easy, so "easy" is extrapolated, never measured. Spawn counts are flat
 * between medium and hard (2.3 / 2.3): official hard missions get harder through rules, abominations
 * and objectives, not more spawn tokens. The generator keeps a gentle designed slope on top
 * (`target` below) so the difficulty ladder is monotonic; `measured` documents the raw numbers.
 */
export const BALANCE = {
  /** Per difficulty. `measured` = library averages (n = map-ready missions with tokens); `target` = what the generator aims for (monotonic). */
  perDifficulty: {
    easy: {
      n: 1,
      measured: { spawns: 1, closedDoors: 2, openDoors: 0, tiles: 4, objectives: 2, rules: 4, abominationText: 0, carText: 0, noiseText: 0 },
      target: { spawns: 1.9, abominationProb: 0, objectives: 2, rules: 1.5, openDoors: 0.2 },
    },
    medium: {
      n: 24,
      measured: { spawns: 2.3, closedDoors: 2.7, openDoors: 0.3, tiles: 5.6, objectives: 2.5, rules: 6.3, abominationText: 0.21, carText: 0.63, noiseText: 0.25 },
      target: { spawns: 2.4, abominationProb: 0.1, objectives: 2.5, rules: 2, openDoors: 0.3 },
    },
    hard: {
      n: 33,
      measured: { spawns: 2.3, closedDoors: 2.2, openDoors: 0.6, tiles: 5.7, objectives: 2.4, rules: 5.4, abominationText: 0.21, carText: 0.27, noiseText: 0.18 },
      target: { spawns: 3.0, abominationProb: 0.3, objectives: 2.9, rules: 2.5, openDoors: 0.6 },
    },
  },
  /**
   * Per survivor band (midpoint of the designed range): spawns 2.0 (1-2, n=8), 2.0 (3-4, n=5), 2.3 (5+, n=19);
   * tiles 4.3 / 4.8 / 5.5; objectives 2.4 / 2.4 / 2.8 (so about +0.15 spawns, +0.27 tiles per survivor).
   */
  perSurvivor: {
    measuredSpawns: { '1-2': 2.0, '3-4': 2.0, '5+': 2.3 },
    measuredTiles: { '1-2': 4.3, '3-4': 4.8, '5+': 5.5 },
    measuredObjectives: { '1-2': 2.4, '3-4': 2.4, '5+': 2.8 },
    /** Spawn shift per survivor away from 4, clamped to +-0.6. */
    spawnsPerSurvivor: 0.15,
    spawnShiftMax: 0.6,
    /** Preferred tile count for `s` survivors: base at 4 survivors + slope per survivor. */
    tilesAt4: 5.0,
    tilesPerSurvivor: 0.27,
    /** Gaussian width (tiles) of the soft preference in `pickMapShape`. */
    tilesSigma: 1.6,
    /** Chance of one extra objective with 5+ survivors (medium/hard); chance of capping at 2 objectives with 1-2 survivors. */
    extraObjectiveProb: 0.35,
    capObjectiveProb: 0.4,
  },
  /** Open doors: 7 of 58 missions (12%), avg 4.1 per such mission, 17% of all doors; every detected one sits on an exterior doorway (an exterior door is closed by default, the Open token opens it). */
  openDoors: { missionProb: 0.12, shareOfDoors: 0.17, max: 3 },
  /** Cars: officials mention a car in 32 of 82 missions' rules (63% of map-ready medium, 27% of hard, only on maps with >= 5 tiles). */
  cars: { minTiles: 5, max: 2 },
  /** Abominations: mentioned in the text of 21% of missions (token detection has low recall: 0.1-0.2 per mission). */
  abomination: { textShare: 0.21 },
} as const;

/**
 * Big boards (> 9 tiles, e.g. 4x4 and 5x5). The numbers above were measured on official boards of 4-9 tiles; a bigger board
 * with the same token counts is mostly empty. Beyond `calibratedMaxTiles` the counts grow with the board; at or below it every
 * helper returns 0 / the old value, so small boards are unchanged (and their seeded output byte-identical).
 *
 * Tuned targets (coloured spawns, plus the one Starting Spawn on top / objective tokens from count-based objectives, before
 * the fixed ones): 9 tiles +0 / +0, 12 tiles +1 / +1, 16 tiles +1 / +2, 20 tiles +2 / +3, 25 tiles +3 / +4.
 */
export const BIG_BOARD = {
  calibratedMaxTiles: 9,
  /** Extra coloured spawns per tile beyond the calibrated range (about the perimeter growth of the board). */
  spawnsPerTile: 0.2,
  /** Extra objective tokens per tile beyond the calibrated range (+1 per ~4 tiles). */
  objectivesPerTile: 0.25,
  /** A third car appears from this many tiles. */
  threeCarsTiles: 16,
} as const;

const beyond = (tiles: number) => Math.max(0, tiles - BIG_BOARD.calibratedMaxTiles);
/** Extra coloured spawns for a board of `tiles` tiles (0 up to 9 tiles). */
export const bigBoardSpawnBonus = (tiles: number) => Math.round(beyond(tiles) * BIG_BOARD.spawnsPerTile);
/** Extra objective tokens for a board of `tiles` tiles (0 up to 9 tiles). */
export const bigBoardObjectiveBonus = (tiles: number) => Math.round(beyond(tiles) * BIG_BOARD.objectivesPerTile);
/** Most cars on a board of `tiles` tiles. */
export const maxCarsFor = (tiles: number): number => (tiles >= BIG_BOARD.threeCarsTiles ? 3 : BALANCE.cars.max);
