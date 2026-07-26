import { nanoid } from 'nanoid';
import { createBloodStain, createCampaign, createCoverPage, createMission, createObjective, createSpecialRule } from './factories';
import { GRID_SIZE } from './mapGeometry';
import { assetUrl, defaultTokenScale } from './assetManifest';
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

// Spawn icon art is landscape at rotation 0, so it lines up with a
// horizontal street (a top/bottom edge) as-is and needs a 90deg turn for a
// vertical one (a left/right edge).
function spawnRotationForEdge(edge: TileEdge): number {
  return VERTICAL_EDGES.includes(edge) ? 90 : 0;
}

function missionOne(): Mission {
  tokenOrder = 0;
  // 2x2 block, all four road-corner tiles chained into a loop:
  // (0,0) right+bottom -> (1,0) left+bottom -> (1,1) left+top -> (0,1) top+right -> back to (0,0).
  return createMission({
    name: 'M1 - Bloody Beginnings',
    difficulty: 'easy',
    survivors: 4,
    duration: 30,
    description:
      'A handful of survivors wake up in the middle of the outbreak with nothing but their wits and ' +
      'whatever they can scavenge. Reach the extraction van before the noise draws every zombie in town.',
    objectives: [
      createObjective({ text: 'Search the Blue zone for the Ration Kit.' }),
      createObjective({ text: 'Kill 10 zombies.' }),
      createObjective({ text: 'Barricade the intersection to slow the horde.' }),
      createObjective({ text: 'Move all Survivors to the Exit zone.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'Curfew',
        description: 'At the start of each Zombie Phase after Round 3, add one extra Walker to each Spawn zone.',
      }),
      createSpecialRule({
        title: 'Light Sleepers',
        description: 'The first Noise Zombie card drawn each Round is drawn face up instead of resolved blind.',
      }),
      createSpecialRule({
        title: 'Scavenged Ammo',
        description: 'Ranged weapons cannot be reloaded from the Supply pile; ammo is only found by searching.',
      }),
    ],
    legendPosition: 'right' as LegendPosition,
    map: {
      tiles: [
        makeTile('1R', 0, 0, 90),
        makeTile('2R', 1, 0, 180),
        makeTile('1V', 0, 1, 0),
        makeTile('2V', 1, 1, 270),
      ],
      tokens: [
        makeToken('Spawn-Red', roadPoint(0, 0, 'right').x, roadPoint(0, 0, 'right').y, {
          rotation: spawnRotationForEdge('right'),
        }),
        makeToken('Spawn-Red', roadPoint(1, 1, 'top').x, roadPoint(1, 1, 'top').y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-Blue', roadPoint(0, 1, 'top').x, roadPoint(0, 1, 'top').y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Objective-Blue', 30, 30),
        makeToken('Survivor Starting Zone', 218, 218),
        makeToken('Exit', roadPoint(1, 0, 'bottom', 30).x, roadPoint(1, 0, 'bottom', 30).y),
      ],
    },
    bloodStains: [stain('X', 650, 880, 15, 60), stain('d', 90, 950, 200, 48)],
  });
}

function missionTwo(): Mission {
  tokenOrder = 0;
  // 3x2 block: a horizontal street runs along both rows, with a vertical
  // link down the rightmost column connecting them into one network.
  return createMission({
    name: 'M2 - Supply Run',
    difficulty: 'medium',
    survivors: 4,
    duration: 45,
    description:
      'Word is a delivery truck full of gear never made it out of the industrial district. The survivors ' +
      'need to secure its cargo before rival scavengers - or worse - beat them to it.',
    objectives: [
      createObjective({ text: 'Open the Pimp Weapon Crate.' }),
      createObjective({ text: 'Search both Green zones.' }),
      createObjective({ text: 'Recover the delivery manifest from the loading dock.' }),
      createObjective({ text: 'Clear the Spawn zone nearest the crate.' }),
      createObjective({ text: 'Escape with at least one weapon crate item through the Exit.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'Rival Scavengers',
        description: 'Whenever a Survivor searches a zone, roll a die. On a 1, a Zombie Spawn occurs there instead.',
      }),
      createSpecialRule({
        title: 'Heavy Load',
        description: 'A Survivor carrying an item from the Weapon Crate cannot run for the rest of the mission.',
      }),
      createSpecialRule({
        title: 'Tools of the Trade',
        description: 'Each Objective gives 5 Adrenaline points to the Survivor who takes it.',
      }),
      createSpecialRule({
        title: 'Locked Down',
        description: 'The Weapon Crate cannot be opened until both Green zones have been searched.',
      }),
    ],
    legendPosition: 'auto' as LegendPosition,
    map: {
      tiles: [
        makeTile('7R', 0, 0, 0),
        makeTile('8V', 1, 0, 0),
        makeTile('2R', 2, 0, 180),
        makeTile('6R', 0, 1, 0),
        makeTile('8V', 1, 1, 0),
        makeTile('2V', 2, 1, 270),
      ],
      tokens: [
        makeToken('Spawn-Green', roadPoint(0, 0, 'top').x, roadPoint(0, 0, 'top').y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-Green', roadPoint(0, 1, 'left').x, roadPoint(0, 1, 'left').y, {
          rotation: spawnRotationForEdge('left'),
        }),
        makeToken('Objective-Green', 340, 30),
        makeToken('Objective-Green', 192, 150),
        makeToken('Pimweapon Crate', 340, 220),
        makeToken('Survivor Starting Zone', 192, 40),
        makeToken('Exit', roadPoint(0, 0, 'top', 40).x, roadPoint(0, 0, 'top', 40).y),
      ],
    },
    bloodStains: [stain('F', 700, 300, 45, 72), stain('l', 150, 700, 320, 56), stain('9', 500, 980, 0, 64)],
  });
}

function missionThree(): Mission {
  tokenOrder = 0;
  // 2x3 block: both columns run as connected through-streets, cross-linked
  // at the top and bottom rows so the whole map is one road network.
  return createMission({
    name: 'M3 - Last Stand',
    difficulty: 'hard',
    survivors: 6,
    duration: 60,
    description:
      "The horde has found the safehouse. There's no more running - the survivors must hold the line " +
      'until the rescue chopper arrives, or die trying.',
    objectives: [
      createObjective({ text: 'Survive until Round 10.' }),
      createObjective({ text: 'Kill 1 Abomination.' }),
      createObjective({ text: 'Silence the Noise source before Round 3.' }),
      createObjective({ text: 'Hold the Starting Spawn zone for 2 full Rounds.' }),
      createObjective({ text: 'Keep at least 4 Survivors alive.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'They Just Keep Coming',
        description: 'At the end of every Zombie Phase, add one extra Walker to every Spawn zone on the board.',
      }),
      createSpecialRule({
        title: 'No Retreat',
        description: "Survivors may not move onto tiles adjacent to the board's edge after Round 5.",
      }),
      createSpecialRule({
        title: 'Surrounded',
        description: 'Zombies may spawn in any Spawn zone regardless of Survivor line of sight this mission.',
      }),
      createSpecialRule({
        title: 'Last Stand',
        description: 'Survivors reduced to 0 Actions may still perform one free Combat Action per Round.',
      }),
    ],
    legendPosition: 'left' as LegendPosition,
    map: {
      tiles: [
        makeTile('1R', 0, 0, 90),
        makeTile('1V', 1, 0, 180),
        makeTile('3R', 0, 1, 0),
        makeTile('17V', 1, 1, 0),
        makeTile('2R', 0, 2, 0),
        makeTile('2V', 1, 2, 270),
      ],
      tokens: [
        makeToken('Spawn-Red', roadPoint(0, 0, 'right').x, roadPoint(0, 0, 'right').y, {
          rotation: spawnRotationForEdge('right'),
        }),
        makeToken('Spawn-Red', roadPoint(1, 0, 'left').x, roadPoint(1, 0, 'left').y, {
          rotation: spawnRotationForEdge('left'),
        }),
        makeToken('Spawn-Red', roadPoint(0, 2, 'top').x, roadPoint(0, 2, 'top').y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-StartingSpawn', roadPoint(1, 2, 'top').x, roadPoint(1, 2, 'top').y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Objective-Red', 64, 192),
        makeToken('Noise Token', 170, 190),
        makeToken('Noise Token', 60, 320),
        makeToken('Survivor Starting Zone', 30, 30),
        makeToken('Exit', 230, 370),
      ],
    },
    bloodStains: [
      stain('R', 200, 250, 90, 80),
      stain('J', 700, 500, 160, 64),
      stain('*', 620, 950, 30, 52),
      stain('t', 100, 850, 270, 60),
    ],
  });
}

export function createExampleCampaign(): Campaign {
  return createCampaign({
    title: 'Clanker-Z Outbreak',
    edition: 'Zombicide: 2nd Edition',
    pageSize: 'A4',
    coverPage: createCoverPage({ enabled: true, illustrationDataUrl: assetUrl('images/default_cover.png') }),
    missions: [missionOne(), missionTwo(), missionThree()],
  });
}
