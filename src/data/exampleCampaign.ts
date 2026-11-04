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
import { extraPageKey } from './decorationPages';
import { GRID_SIZE } from './mapGeometry';
import { assetUrl } from './assetManifest';
import { DEFAULT_EDITION_THEME_ID } from './editionThemes';
import { createTokenFactory, makeTile, roadPoint, roomPoint, spawnRotationForEdge, streetMouth } from './mapPlacement';
import type { Campaign, ExtraMap, LegendPosition, Mission } from './types';

function stain(type: string, offsetX: number, offsetY: number, rotation: number, size: number, page?: string) {
  return createBloodStain({ type, offsetX, offsetY, rotation, size, ...(page ? { page } : {}) });
}

// Map-design rules (tile uniqueness, street pairing, spawn/exit/start-zone
// placement, car limits, arc constraints) live in the doc comment of
// `mapPlacement.ts` - read it before editing these layouts.

function missionOne(): Mission {
  const makeToken = createTokenFactory();
  // 2x2 crossroads: two boulevards crossing at the center of the block,
  // with street mouths running off all four board edges. 1R rotated 90
  // contributes its strips to the north and west arms, 2R rotated 180 to
  // the north and east, 17V rotated 90 to the south and west, 18V rotated
  // 270 to the south and east.
  return createMission({
    name: 'M1 - First Light',
    mapLabel: 'The Supermarket Block',
    mapLabelVisible: true,
    difficulty: 'easy',
    survivors: 4,
    duration: 30,
    description:
      'Dawn breaks over a dead city. The survivors slept through the collapse in a boarded-up apartment, ' +
      'and the crossroads outside are already crawling. Grab what you can from the supermarket and slip ' +
      'away south before the horde notices anyone was ever here.',
    objectives: [
      createObjective({ text: 'Take the [objective-blue] Objective: the Ration Kit left on the supermarket shelves.' }),
      createObjective({ text: 'Take the [objective-red] Objective: the car keys somewhere in the garden shop.' }),
      createObjective({ text: 'Reach the [exit] Exit zone with every Survivor. A Survivor standing there may escape at the end of their Turn.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'Rude Awakening',
        description: 'Survivors start with no equipment. The first Search Action each Survivor takes this mission is free.',
      }),
      createSpecialRule({
        title: "Don't Wake the Street",
        description: 'At the end of any Round in which a Survivor made [noise] Noise in a street zone, add one Walker to the nearest [spawn] Spawn zone.',
      }),
      createSpecialRule({
        title: 'The Ration Kit',
        description: 'The [objective-blue] Objective gives no Adrenaline. Instead, while carried, all Food Equipment cards count as full heals.',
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
      stain('=', 533, 448, 255, 104),
      stain('y', 79, 1008, 315, 71),
      stain('D', 721, 1065, 75, 67),
      stain('J', 658, 598, 195, 68),
      stain('ò', 294, 78, 60, 63),
    ],
    artworks: [createArtwork({ source: assetUrl('images/items/food.png'), offsetX: 574, offsetY: 451, rotation: 0, size: 175 })],
    layout: { diagramPosition: { x: 625, y: 912 } },
  });
}

function missionTwo(): Mission {
  const makeToken = createTokenFactory();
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
    mapLabel: 'The Clinic District',
    mapLabelVisible: true,
    difficulty: 'medium',
    survivors: 4,
    duration: 45,
    description:
      'The safehouse medicine box is down to gauze and aspirin, and one of the survivors will not last ' +
      'the week without antibiotics. The good news: the walk-in clinic on the north side still has ' +
      'stock behind a coded storeroom door. The bad news: everyone else left alive in this city has ' +
      'had the same idea.',
    objectives: [
      createObjective({ text: 'Take both [objective-green] Objectives: the staff keycards that open the clinic storeroom.' }),
      createObjective({ text: 'Open the Supply Crate in the clinic storeroom and take the antibiotics.' }),
      createObjective({ text: 'Take the [objective-red] Objective: the supplier’s delivery manifest in the apartment office.' }),
      createObjective({ text: 'Escape at least 3 Survivors through the [exit] Exit zone, antibiotics in hand.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'Coded Door',
        description: 'The storeroom [door] door and its Supply Crate stay shut until both [objective-green] Objectives have been taken.',
      }),
      createSpecialRule({
        title: 'Rival Scavengers',
        description: 'The first time each building zone is searched, roll a die. [d1]: resolve a Zombie card there instead of drawing Equipment. [d2]-[d3]: search as normal. [d4]-[d5]: search as normal, and the Search makes no Noise. [d6]: the rival crew left a stash, so draw one extra Equipment card.',
      }),
      createSpecialRule({
        title: 'Heavy Haul',
        description: 'The Survivor carrying the antibiotics cannot Run and makes [noise] Noise in every zone they enter.',
      }),
      createSpecialRule({
        title: 'The Manifest',
        description: 'The [objective-red] Objective gives 5 Adrenaline and reveals the location of the next stash: keep it for the campaign.',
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
      stain('9', 387, 1057, 0, 64),
      stain('g', 606, 715, 0, 199),
    ],
    artworks: [createArtwork({ source: assetUrl('images/items/toolkit.png'), offsetX: 604, offsetY: 715, rotation: 0, size: 170 })],
    layout: {
      diagramPosition: { x: 494, y: 473 },
      mapScale: 1.062,
      mapOffsetX: 136,
      mapOffsetY: 0,
      legendWidth: 307,
      legendAlongOffset: 0,
      mapPosition: { x: 72, y: 598 },
    },
  });
}

// M3's second board, "Radio Tower". Design decisions for a split-group map:
// - Tile numbers are unique per MISSION, so it uses 3R/4R, which the main map
//   (2, 5, 6, 8, 9, 16, 17, 18, 19) does not.
// - 2x1, both tiles rotated 90 so a north-south boulevard runs between them
//   (3R's right strip + 4R's left strip) and their outer strips run off the
//   top/bottom edges. Neither tile has a corner arc.
// - It has its own Survivor Starting Zone (the split group) and its own
//   spawns at the boulevard's mouths, but NO Exit: a mission has exactly one
//   Exit (on the main map); the "Split Up" rule lets Map 2 Survivors count as
//   being in it once the radio Objective is taken.
function radioTowerMap(): ExtraMap {
  const makeToken = createTokenFactory();
  return {
    id: nanoid(),
    label: 'Radio Tower',
    labelVisible: true,
    layout: { diagramPosition: { x: 488, y: 531 } },
    map: {
      tiles: [makeTile('3R', 0, 0, 90), makeTile('4R', 1, 0, 90)],
      tokens: [
        makeToken('Spawn-Red', streetMouth(2, 1, 'top', 1).x, streetMouth(2, 1, 'top', 1).y, {
          rotation: spawnRotationForEdge('top'),
        }),
        makeToken('Spawn-Red', streetMouth(2, 1, 'bottom', 1).x, streetMouth(2, 1, 'bottom', 1).y, {
          rotation: spawnRotationForEdge('bottom'),
        }),
        // The radio shop: 3R's store room (rotated 90).
        makeToken('Objective-White', roomPoint(0, 0, 0.5, 0.65).x, roomPoint(0, 0, 0.5, 0.65).y),
        // The diner the second group holes up in (4R rotated 90).
        makeToken('Survivor Starting Zone', roomPoint(1, 0, 0.5, 0.65).x, roomPoint(1, 0, 0.5, 0.65).y),
      ],
    },
  };
}

function missionThree(): Mission {
  const makeToken = createTokenFactory();
  const radioTower = radioTowerMap();
  const extraPage = extraPageKey(radioTower.id);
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
    mapLabel: 'The Crossroads',
    mapLabelVisible: true,
    difficulty: 'hard',
    survivors: 6,
    duration: 60,
    description:
      'The radio finally caught a live voice: an evac convoy sweeps the southern avenue at nightfall - ' +
      'anyone at the pickup point gets a seat, anyone late gets left behind. The safehouse sits one ' +
      'block from the pickup, the horde has smelled the engines, and the boulevard outside is already ' +
      'walled off with wrecks.',
    objectives: [
      createObjective({ text: 'Take all three [objective-red] Objectives: fuel canisters the convoy needs.' }),
      createObjective({ text: 'Open the armory: the Supply Crate stashed under the pool table.' }),
      createObjective({ text: 'Radio Tower (Map 2): take the [objective] Objective to patch the convoy radio through.' }),
      createObjective({ text: 'Hold out, then run: at least 4 Survivors must be in the [exit] Exit zone at the end of Round 12.' }),
    ],
    specialRules: [
      createSpecialRule({
        title: 'They Just Keep Coming',
        description: 'At the end of every Zombie Phase, add one Walker to each red [spawn] Spawn zone.',
      }),
      createSpecialRule({
        title: 'Fuel Run',
        description: 'Each [objective-red] Objective taken lets the Survivors immediately remove one red [spawn] Spawn zone of their choice from the board.',
      }),
      createSpecialRule({
        title: 'Roadblock',
        description: 'The two abandoned cars block the boulevard: Zombies treat them as walls. A Survivor may climb over one for 1 extra Movement point, and may Search the police car once.',
      }),
      createSpecialRule({
        title: 'Split Up',
        description:
          'Three Survivors start on each map. The maps are separate: no movement, line of sight or trading between them. ' +
          'Once the [objective] Objective on Map 2 is taken, every Survivor still on Map 2 counts as standing in the [exit] Exit zone.',
      }),
      createSpecialRule({
        title: 'No Stragglers',
        description: 'The convoy does not wait. Any Survivor not in the [exit] Exit zone at the end of Round 12 is lost.',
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
      stain('g', 683, 1039, 330, 67),
      stain('-', 77, 633, 75, 60),
      stain('R', 298, 761, 270, 56),
      stain('=', 72, 126, 105, 67),
      stain('X', 266, 885, 15, 70),
      stain('9', 514, 510, 0, 64),
      stain('h', 330, 731, 0, 127, extraPage),
      stain('i', 715, 61, 0, 64, extraPage),
    ],
    artworks: [
      createArtwork({ source: assetUrl('images/items/axe.png'), offsetX: 637, offsetY: 1018, rotation: 14, size: 140 }),
      createArtwork({
        source: assetUrl('images/items/advanced_night_vision_goggles.png'),
        offsetX: 399,
        offsetY: 681,
        rotation: 346,
        size: 207,
        page: extraPage,
      }),
    ],
    layout: { diagramPosition: { x: 517, y: 506 } },
    extraMaps: [radioTower],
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
