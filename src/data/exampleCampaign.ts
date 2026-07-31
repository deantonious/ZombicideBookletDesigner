import { nanoid } from 'nanoid';
import {
  createArtwork,
  createBloodStain,
  createCampaign,
  createCoverPage,
  createMission,
  createObjective,
  createSpecialRule,
} from './factories';
import { GRID_SIZE } from './mapGeometry';
import { assetUrl, defaultTokenScale } from './assetManifest';
import { DEFAULT_EDITION_THEME_ID } from './editionThemes';
import type { TileEdge } from './tileMetadata';
import type { Campaign, LegendPosition, Mission, PlacedTile, PlacedToken, TileRotation } from './types';

function makeTile(tileName: string, gridX: number, gridY: number, rotation: TileRotation = 0): PlacedTile {
  return { id: nanoid(), tileName, gridX, gridY, rotation };
}

let tokenOrder = 0;
function makeToken(tokenName: string, x: number, y: number, overrides: Partial<PlacedToken> = {}): PlacedToken {
  return { id: nanoid(), tokenName, x, y, rotation: 0, scale: defaultTokenScale(tokenName), order: tokenOrder++, ...overrides };
}

function stain(type: string, offsetX: number, offsetY: number, rotation: number, size: number) {
  return createBloodStain({ type, offsetX, offsetY, rotation, size });
}

const ROAD_INSET = 44;
const VERTICAL_EDGES: TileEdge[] = ['left', 'right'];

/**
 * A point near the middle of a placed tile's road edge, `along` px further
 * along that edge (tangentially) to spread multiple tokens across the same
 * street without stacking them. `gridX`/`gridY` are grid cells, matching
 * `PlacedTile`; the returned x/y are absolute canvas pixels like
 * `PlacedToken.x/y`. Callers are responsible for only naming an edge that
 * `rotatedRoadEdges(tileName, rotation)` actually returns for that tile.
 *
 * Because street strips hug tile edges (see `tileMetadata.ts`), a paired
 * boulevard's centerline is the shared edge itself - so a "street mouth"
 * token at the board edge sits at the *shared* grid line between the two
 * tiles carrying the strips, e.g. `roadPoint(0, 0, 'right')` for a mouth
 * on the boulevard between columns 0 and 1.
 */
function roadPoint(gridX: number, gridY: number, edge: TileEdge, along = 0): { x: number; y: number } {
  const cx = gridX * GRID_SIZE + GRID_SIZE / 2;
  const cy = gridY * GRID_SIZE + GRID_SIZE / 2;
  switch (edge) {
    case 'top':
      return { x: cx + along, y: cy - ROAD_INSET };
    case 'bottom':
      return { x: cx + along, y: cy + ROAD_INSET };
    case 'left':
      return { x: cx - ROAD_INSET, y: cy + along };
    case 'right':
      return { x: cx + ROAD_INSET, y: cy + along };
  }
}

/**
 * A point where a street runs off the board - the spot for a Spawn or
 * Exit token "at the mouth" of a boulevard. `line` is the grid line the
 * boulevard is centered on (e.g. `1` for the boulevard between rows/
 * columns 0 and 1, since paired street strips hug their shared edge), and
 * `cols`/`rows` are the map's size in cells. The point sits 20px inside
 * the named board edge, matching the inset `roadPoint` produces.
 */
function streetMouth(cols: number, rows: number, edge: TileEdge, line: number): { x: number; y: number } {
  const inset = GRID_SIZE / 2 - ROAD_INSET;
  const c = line * GRID_SIZE;
  switch (edge) {
    case 'top':
      return { x: c, y: inset };
    case 'bottom':
      return { x: c, y: rows * GRID_SIZE - inset };
    case 'left':
      return { x: inset, y: c };
    case 'right':
      return { x: cols * GRID_SIZE - inset, y: c };
  }
}

/**
 * A point inside a placed tile at fractional coordinates of the tile's
 * *rendered* (already-rotated) art - `fx`/`fy` in [0,1] across the cell.
 * Used to drop tokens inside specific building rooms; the fractions were
 * read off the rotated tile art by eye (rotating the unrotated-art
 * fraction (x,y) by 90deg cw maps it to (1-y,x), 180 to (1-x,1-y), 270 to
 * (y,1-x)).
 */
function roomPoint(gridX: number, gridY: number, fx: number, fy: number): { x: number; y: number } {
  return { x: (gridX + fx) * GRID_SIZE, y: (gridY + fy) * GRID_SIZE };
}

// Spawn icon art is landscape at rotation 0, so it lies across a
// north-south street as-is and needs a 90deg turn to lie across an
// east-west one.
function spawnRotationForEdge(edge: TileEdge): number {
  return VERTICAL_EDGES.includes(edge) ? 90 : 0;
}

// Car art is portrait/nose-up at rotation 0, the opposite of spawn icons:
// 0/180 parks it on a north-south street, 90/270 on an east-west one.

/**
 * Example-campaign map rules, enforced by hand when editing these layouts
 * (the road-strip pairing is regression-tested in
 * `exampleCampaign.test.ts`, the rest is not machine-checked):
 * - `R`/`V` are the two faces of the same physical tile, so a mission may
 *   use each tile *number* at most once (`5R` and `5V` together is a map
 *   you cannot physically build with one core box).
 * - Streets form full boulevards: every shared edge either has strips on
 *   *both* sides or on neither, and every street segment ends at another
 *   street (T-junction) or runs off the board (a "mouth").
 * - Exactly one Survivor Starting Zone (inside a building room) and
 *   exactly one Exit (at a street mouth) per mission.
 * - Zombie Spawn tokens sit at board-edge street mouths, rotated to lie
 *   across the street via `spawnRotationForEdge`.
 * - Cars only on maps at least 3x3 tiles, at most 2 per mission, parked
 *   on streets and rotated to the street direction (see the car note
 *   above).
 * - Loot crates and Objective tokens go inside building rooms
 *   (`roomPoint`), never in the street.
 * - No Door, Noise, Light Beam, objective-card, survivor or zombie
 *   standee tokens - the printed map only shows setup, not play state.
 * - Some tiles paint a small quarter-turn street arc in one corner, NOT
 *   captured by `roadEdges` (verified at high resolution: 1R, 2R and 9V
 *   have one in their unrotated bottom-left corner, 7V in its
 *   bottom-right, 5R in its top-right; 2V, 3R, 5V, 6V, 8V, 16V, 17V,
 *   18V, 19V and 10V have none). An arc's two ends must not dead-end
 *   into a neighbor's building wall, so place/rotate arc tiles so the
 *   arc lands on a *board corner* (both ends run off the map) or meets
 *   matching street art - this is what decides which corner of the map
 *   each arc tile goes in below.
 */

function missionOne(): Mission {
  tokenOrder = 0;
  // 2x2 crossroads: two boulevards crossing at the center of the block,
  // with street mouths running off all four board edges. 1R rotated 90
  // contributes its strips to the north and west arms, 2R rotated 180 to
  // the north and east, 17V rotated 90 to the south and west, 18V rotated
  // 270 to the south and east.
  return createMission({
    name: 'M1 - First Light',
    difficulty: 'easy',
    survivors: 4,
    duration: 30,
    description:
      'Dawn breaks over a dead city. The survivors slept through the collapse in a boarded-up apartment, ' +
      'and the crossroads outside are already crawling. Grab what you can from the supermarket and slip ' +
      'away south before the horde notices anyone was ever here.',
    objectives: [
      createObjective({ text: 'Take the blue Objective: the Ration Kit left on the supermarket shelves.' }),
      createObjective({ text: 'Take the red Objective: the car keys somewhere in the garden shop.' }),
      createObjective({ text: 'Reach the Exit zone with every Survivor. A Survivor standing there may escape at the end of their Turn.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'Rude Awakening',
        description: 'Survivors start with no equipment. The first Search Action each Survivor takes this mission is free.',
      }),
      createSpecialRule({
        title: "Don't Wake the Street",
        description: 'At the end of any Round in which a Survivor made Noise in a street zone, add one Walker to the nearest Spawn zone.',
      }),
      createSpecialRule({
        title: 'The Ration Kit',
        description: 'The blue Objective gives no Adrenaline. Instead, while carried, all Food Equipment cards count as full heals.',
      }),
    ],
    legendPosition: 'auto' as LegendPosition,
    map: {
      tiles: [
        makeTile('1R', 0, 0, 90),
        makeTile('2R', 1, 0, 180),
        makeTile('17V', 0, 1, 90),
        makeTile('18V', 1, 1, 270),
      ],
      tokens: [
        makeToken('Spawn-Red', streetMouth(2, 2, 'top', 1).x, streetMouth(2, 2, 'top', 1).y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-Red', streetMouth(2, 2, 'right', 1).x, streetMouth(2, 2, 'right', 1).y, {
          rotation: spawnRotationForEdge('right'),
        }),
        // The supermarket shelf room at the center of 1R (rotated 90).
        makeToken('Objective-Blue', roomPoint(0, 0, 0.5, 0.5).x, roomPoint(0, 0, 0.5, 0.5).y),
        // The garden shop at the center of 2R (rotated 180).
        makeToken('Objective-Red', roomPoint(1, 0, 0.5, 0.5).x, roomPoint(1, 0, 0.5, 0.5).y),
        // The boarded-up apartment living room in 18V (rotated 270).
        makeToken('Survivor Starting Zone', roomPoint(1, 1, 0.35, 0.8).x, roomPoint(1, 1, 0.35, 0.8).y),
        makeToken('Exit', streetMouth(2, 2, 'bottom', 1).x, streetMouth(2, 2, 'bottom', 1).y),
      ],
    },
    bloodStains: [
      stain('=', 571, 425, 255, 56),
      stain('y', 72, 1041, 315, 71),
      stain('D', 721, 1065, 75, 67),
      stain('J', 658, 598, 195, 68),
      stain('ò', 335, 123, 60, 63),
    ],
    artworks: [createArtwork({ source: assetUrl('images/items/food.png'), offsetX: 196, offsetY: 743, rotation: 0, size: 220 })],
    layout: { diagramPosition: { x: 500, y: 420 } },
  });
}

function missionTwo(): Mission {
  tokenOrder = 0;
  // 3x2: an east-west boulevard between the two rows with mouths at both
  // ends, a north avenue between columns 0 and 1 (16V rotated 180 pairing
  // with 18V rotated 180), and 17V's west lane running south out of the
  // board past the bar. 9V rotated 180 puts the clinic block in the
  // northeast with its street arc on the board's NE corner; 7V closes the
  // southeast corner so its bottom-right street arc runs off the board's
  // SE corner, with 8V rotated 270 carrying the boulevard between the bar
  // and the corner block.
  return createMission({
    name: 'M2 - The Clinic Job',
    difficulty: 'medium',
    survivors: 4,
    duration: 45,
    description:
      'The safehouse medicine box is down to gauze and aspirin, and one of the survivors will not last ' +
      'the week without antibiotics. The good news: the walk-in clinic on the north side still has ' +
      'stock behind a coded storeroom door. The bad news: everyone else left alive in this city has ' +
      'had the same idea.',
    objectives: [
      createObjective({ text: 'Take both green Objectives: the staff keycards that open the clinic storeroom.' }),
      createObjective({ text: 'Open the Supply Crate in the clinic storeroom and take the antibiotics.' }),
      createObjective({ text: 'Take the red Objective: the supplier’s delivery manifest in the apartment office.' }),
      createObjective({ text: 'Escape at least 3 Survivors through the Exit zone, antibiotics in hand.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'Coded Door',
        description: 'The Supply Crate cannot be opened until both green Objectives have been taken.',
      }),
      createSpecialRule({
        title: 'Rival Scavengers',
        description: 'The first time each building zone is searched, roll a die. On a 1, resolve a Zombie card there instead of drawing Equipment.',
      }),
      createSpecialRule({
        title: 'Heavy Haul',
        description: 'The Survivor carrying the antibiotics cannot Run and makes Noise in every zone they enter.',
      }),
      createSpecialRule({
        title: 'The Manifest',
        description: 'The red Objective gives 5 Adrenaline and reveals the location of the next stash: keep it for the campaign.',
      }),
    ],
    legendPosition: 'auto' as LegendPosition,
    map: {
      tiles: [
        makeTile('16V', 0, 0, 180),
        makeTile('18V', 1, 0, 180),
        makeTile('9V', 2, 0, 180),
        makeTile('17V', 0, 1, 0),
        makeTile('8V', 1, 1, 270),
        makeTile('7V', 2, 1, 0),
      ],
      tokens: [
        makeToken('Spawn-Red', streetMouth(3, 2, 'top', 1).x, streetMouth(3, 2, 'top', 1).y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-Green', streetMouth(3, 2, 'right', 1).x, streetMouth(3, 2, 'right', 1).y, {
          rotation: spawnRotationForEdge('right'),
        }),
        // 17V's west lane hugs the board edge, so this mouth sits on the
        // lane itself rather than on a shared grid line.
        makeToken('Spawn-Blue', roadPoint(0, 1, 'left').x, roadPoint(0, 1, 'bottom').y, {
          rotation: spawnRotationForEdge('bottom'),
        }),
        // The crew plans the job around the map table in 16V's office
        // (rotated 180).
        makeToken('Survivor Starting Zone', roomPoint(0, 0, 0.45, 0.5).x, roomPoint(0, 0, 0.45, 0.5).y),
        // The clinic storeroom: 9V's washroom suite (rotated 180).
        makeToken('Pimweapon Crate', roomPoint(2, 0, 0.15, 0.58).x, roomPoint(2, 0, 0.15, 0.58).y),
        // Keycards: behind the bar in 17V, and in 7V's corner apartment.
        makeToken('Objective-Green', roomPoint(0, 1, 0.3, 0.35).x, roomPoint(0, 1, 0.3, 0.35).y),
        makeToken('Objective-Green', roomPoint(2, 1, 0.85, 0.35).x, roomPoint(2, 1, 0.85, 0.35).y),
        // The manifest in 18V's back office (rotated 180).
        makeToken('Objective-Red', roomPoint(1, 0, 0.4, 0.6).x, roomPoint(1, 0, 0.4, 0.6).y),
        makeToken('Exit', streetMouth(3, 2, 'left', 1).x, streetMouth(3, 2, 'left', 1).y),
      ],
    },
    bloodStains: [
      stain('F', 697, 55, 45, 72),
      stain('l', 150, 700, 320, 56),
      stain('9', 500, 980, 0, 64),
      stain('g', 559, 484, 0, 199),
    ],
    artworks: [createArtwork({ source: assetUrl('images/items/toolkit.png'), offsetX: 557, offsetY: 472, rotation: 0, size: 190 })],
  });
}

function missionThree(): Mission {
  tokenOrder = 0;
  // 3x3 grid city: an east-west boulevard between rows 0 and 1 crossing a
  // full-height north-south avenue between columns 0 and 1 (2V/16V lanes
  // over 17V/18V lanes over 8V/5V lanes). All four tiles around the
  // central junction are rotated so their painted street corners meet
  // exactly there; 9V's corner arc lands on the board's NE corner, and
  // the other tiles are arc-free (see the arc rule above). 19V's
  // street-less apartment block fills the southeast corner. Two abandoned
  // cars block the boulevard's east arm.
  return createMission({
    name: 'M3 - Last Stand at the Crossroads',
    difficulty: 'hard',
    survivors: 6,
    duration: 60,
    description:
      'The radio finally caught a live voice: an evac convoy sweeps the southern avenue at nightfall - ' +
      'anyone at the pickup point gets a seat, anyone late gets left behind. The safehouse sits one ' +
      'block from the pickup, the horde has smelled the engines, and the boulevard outside is already ' +
      'walled off with wrecks.',
    objectives: [
      createObjective({ text: 'Take all three red Objectives: fuel canisters the convoy needs.' }),
      createObjective({ text: 'Open the armory: the Supply Crate stashed under the pool table.' }),
      createObjective({ text: 'Hold out, then run: at least 4 Survivors must be in the Exit zone at the end of Round 12.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'They Just Keep Coming',
        description: 'At the end of every Zombie Phase, add one Walker to each red Spawn zone.',
      }),
      createSpecialRule({
        title: 'Fuel Run',
        description: 'Each red Objective taken lets the Survivors immediately remove one red Spawn zone of their choice from the board.',
      }),
      createSpecialRule({
        title: 'Roadblock',
        description: 'The two abandoned cars block the boulevard: Zombies treat them as walls. A Survivor may climb over one for 1 extra Movement point, and may Search the police car once.',
      }),
      createSpecialRule({
        title: 'No Stragglers',
        description: 'The convoy does not wait. Any Survivor not in the Exit zone at the end of Round 12 is lost.',
      }),
    ],
    legendPosition: 'auto' as LegendPosition,
    map: {
      tiles: [
        makeTile('2V', 0, 0, 90),
        makeTile('16V', 1, 0, 270),
        makeTile('9V', 2, 0, 180),
        makeTile('17V', 0, 1, 90),
        makeTile('18V', 1, 1, 270),
        makeTile('6V', 2, 1, 90),
        makeTile('8V', 0, 2, 0),
        makeTile('5V', 1, 2, 0),
        makeTile('19V', 2, 2, 0),
      ],
      tokens: [
        // The horde pours in from every street mouth but the pickup.
        makeToken('Spawn-Red', streetMouth(3, 3, 'top', 1).x, streetMouth(3, 3, 'top', 1).y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-Red', streetMouth(3, 3, 'left', 1).x, streetMouth(3, 3, 'left', 1).y, {
          rotation: spawnRotationForEdge('left'),
        }),
        makeToken('Spawn-Red', streetMouth(3, 3, 'right', 1).x, streetMouth(3, 3, 'right', 1).y, {
          rotation: spawnRotationForEdge('right'),
        }),
        // The roadblock: bumper to bumper on the boulevard centerline,
        // right where the north avenue tees in.
        makeToken('Car-PoliceCar', 205, 1 * GRID_SIZE, { rotation: 90 }),
        makeToken('Car-Humvee', 300, 1 * GRID_SIZE, { rotation: 270 }),
        // Fuel canisters, one per outlying building: 9V's storage room
        // (rotated 180), 16V's map-table office (rotated 270), and 19V's
        // garage, right next to the dead delivery van.
        makeToken('Objective-Red', roomPoint(2, 0, 0.85, 0.45).x, roomPoint(2, 0, 0.85, 0.45).y),
        makeToken('Objective-Red', roomPoint(1, 0, 0.5, 0.45).x, roomPoint(1, 0, 0.5, 0.45).y),
        makeToken('Objective-Red', roomPoint(2, 2, 0.65, 0.85).x, roomPoint(2, 2, 0.65, 0.85).y),
        // The armory crate in the pool hall of 17V (rotated 90).
        makeToken('Pimweapon Crate', roomPoint(0, 1, 0.45, 0.35).x, roomPoint(0, 1, 0.45, 0.35).y),
        // The safehouse: an apartment office at the heart of the block
        // (18V rotated 270).
        makeToken('Survivor Starting Zone', 181.8519337016575, 180.96795580110498, { order: 11 }),
        makeToken('Exit', streetMouth(3, 3, 'bottom', 1).x, streetMouth(3, 3, 'bottom', 1).y, { order: 10 }),
      ],
    },
    bloodStains: [
      stain('g', 708, 1018, 330, 67),
      stain('-', 77, 633, 75, 60),
      stain('R', 298, 761, 270, 56),
      stain('=', 72, 126, 105, 67),
      stain('X', 266, 885, 15, 70),
      stain('9', 593, 538, 0, 64),
    ],
    artworks: [createArtwork({ source: assetUrl('images/items/axe.png'), offsetX: 550, offsetY: 499, rotation: 14, size: 216 })],
    layout: { diagramPosition: { x: 527, y: 915 } },
  });
}

export function createExampleCampaign(): Campaign {
  return createCampaign({
    title: 'Clanker-Z Outbreak',
    edition: DEFAULT_EDITION_THEME_ID,
    pageSize: 'A4',
    coverPage: createCoverPage({
      enabled: true,
      illustrationDataUrl: assetUrl('images/default_cover.png'),
      caption: 'Example Campaign',
      titleOffsetX: 61,
      titleOffsetY: 566,
    }),
    missions: [missionOne(), missionTwo(), missionThree()],
  });
}
