import { nanoid } from 'nanoid';
import { useAppSettingsStore } from '../../store/appSettingsStore';
import { BLOOD_STAIN_GLYPHS } from '../assetManifest';
import type { CharacterSkills, SkillNote } from './skills';
import { tileImageId, type TileColour } from './tileArt';

export type { TileColour };

export const CARD_SCHEMA_VERSION = 2;

export type CardType = 'character' | 'item' | 'spawn' | 'note' | 'objective';
export type CardLang = 'en' | 'es' | 'fr';

export interface CardDimensions {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
}

export const CARD_DIMENSIONS: Record<CardType, CardDimensions> = {
  character: { trimWidthMm: 88, trimHeightMm: 76, bleedMm: 3 },
  item: { trimWidthMm: 41.3, trimHeightMm: 63.5, bleedMm: 3 },
  spawn: { trimWidthMm: 41.3, trimHeightMm: 63.5, bleedMm: 3 },
  note: { trimWidthMm: 63, trimHeightMm: 88, bleedMm: 3 },
  objective: { trimWidthMm: 63, trimHeightMm: 88, bleedMm: 3 },
};

export interface ImageRef {
  /** '' = none, 'builtin:<public-relative-path>' = bundled art, 'idb:<sha256>' = uploaded blob. */
  imageId: string;
  /** Offset X in mm from the default center of the image slot. */
  x: number;
  /** Offset Y in mm from the default center of the image slot. */
  y: number;
  /** Uniform scale multiplier (1 = default fit). */
  scale: number;
  /** Rotation in degrees. */
  rotate: number;
  flipX: boolean;
}

export function emptyImageRef(imageId = ''): ImageRef {
  return { imageId, x: 0, y: 0, scale: 1, rotate: 0, flipX: false };
}

export interface CardBase {
  id: string;
  type: CardType;
  schemaVersion: typeof CARD_SCHEMA_VERSION;
  name: string;
  createdAt: number;
  updatedAt: number;
  printQty: number;
  lang: CardLang;
  tags?: string[];
}

export type CharacterBackKind = 'skills' | 'plain' | 'bio';

export const DEFAULT_ADULT_LIVES = 3;
export const DEFAULT_KID_LIVES = 2;
export const MIN_LIVES = 1;
export const MAX_LIVES = 6;
export const MAX_SKILLS_PER_LEVEL = 6;

export interface CharacterCard extends CardBase {
  type: 'character';
  /** Toggleable Kid icon badge superposed over the survivor header/portrait. */
  isKid: boolean;
  /** Number of red wound boxes above the skull (defaults to 3 adult, 2 kid). */
  lives: number;
  /** @deprecated Legacy field tolerated on import; superseded by `isKid`. */
  variant?: 'normal' | 'kid';
  tint: string;
  portrait: ImageRef;
  skills: CharacterSkills;
  back: {
    kind: CharacterBackKind;
    portrait?: ImageRef;
    /** When defined, overrides the auto-derived skills back notes. */
    skillNotes?: SkillNote[];
    bioText?: string;
    customImage?: ImageRef;
  };
}

export type ItemColor = 'grey' | 'red' | 'blue';
export type ItemKind = 'weapon' | 'item';
export type ItemAmmo = 'bullets' | 'shells';

export interface ItemWeaponStats {
  melee: boolean;
  ranged: boolean;
  rangeMin: number;
  rangeMax: number;
  dice: number;
  accuracy: number;
  damage: number;
  noisyAttack: boolean;
  ammo?: ItemAmmo;
  dual?: boolean;
}

export interface ItemSecondaryAttack {
  rangeMin: number;
  rangeMax: number;
  dice: number;
  accuracy: number;
  damage: number;
}

export interface ItemCard extends CardBase {
  type: 'item';
  /** Official template id from ZCD -blank item cards - front.pdf (e.g. 'p02', 'p20'). */
  templateId?: string;
  color: ItemColor;
  title: string;
  art: ImageRef;
  kind: ItemKind;
  weapon?: ItemWeaponStats;
  /** Secondary attack row used by 2-row official red templates (p09, p10). */
  weapon2?: ItemSecondaryAttack;
  doors?: { opens: boolean; noisy: boolean };
  text?: string;
  back: 'default' | 'military' | { customImage: ImageRef };
}

/** Resolves a stored or legacy ItemCard to one of the 23 official front template ids. */
export function resolveItemTemplateId(
  card: Pick<ItemCard, 'templateId' | 'color' | 'kind' | 'weapon' | 'doors' | 'text'>,
): string {
  const valid = new Set([
    'p01', 'p02', 'p03', 'p04',
    'p06', 'p07', 'p08', 'p09', 'p10', 'p11',
    'p12', 'p13', 'p14', 'p15', 'p16', 'p17', 'p19', 'p20', 'p21', 'p22', 'p23', 'p24', 'p25',
  ]);
  if (card.templateId && valid.has(card.templateId)) return card.templateId;

  const hasText = Boolean((card.text ?? '').trim());
  const isWeapon = card.kind === 'weapon';
  const w = card.weapon;
  const dual = Boolean(w?.dual);
  const noisy = w ? w.noisyAttack : false;
  const ammo = w?.ammo;
  const opensDoor = Boolean(card.doors?.opens);
  const doorNoisy = Boolean(card.doors?.noisy);

  if (card.color === 'grey') {
    if (dual || ammo === 'bullets') return 'p04';
    if (opensDoor && doorNoisy) return 'p03';
    if (opensDoor) return 'p02';
    return 'p01';
  }
  if (card.color === 'red') {
    if (!isWeapon) return 'p06';
    if (ammo === 'shells') return hasText ? 'p10' : 'p08';
    if (ammo === 'bullets') return hasText ? 'p07' : 'p09';
    return 'p11';
  }
  // Blue
  if (!isWeapon) return hasText && (card.text?.length ?? 0) > 40 ? 'p21' : 'p12';
  if (dual && ammo === 'shells') return 'p22';
  if (dual && ammo === 'bullets') return 'p20';
  if (dual) return 'p16';
  if (ammo === 'shells') return 'p23';
  if (ammo === 'bullets') return 'p24';
  if (opensDoor && doorNoisy) return noisy ? 'p13' : 'p15';
  if (opensDoor) return 'p14';
  if (hasText) return (card.text?.length ?? 0) > 70 ? 'p25' : 'p19';
  return 'p17';
}

export type SpawnLayout = 'standard' | 'rush' | 'extra' | 'abomination' | 'special';
export type SpawnRowStyle = 'A' | 'B';
export type SpawnRowValue = number | string;

export interface SpawnCard extends CardBase {
  type: 'spawn';
  layout: SpawnLayout;
  number: string;
  zombieType: string;
  /** Optional named-zombie heading rendered inside the angled bottom rules panel on 'special' layout. */
  specialName?: string;
  icon?: 'none' | 'zombie' | 'shooter';
  art: ImageRef;
  rows: {
    blue: SpawnRowValue;
    yellow: SpawnRowValue;
    orange: SpawnRowValue;
    red: SpawnRowValue;
  };
  footer?: string;
  rowStyle: SpawnRowStyle;
  back: 'default' | { customImage: ImageRef };
}

export interface CardBloodStain {
  id: string;
  glyph: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
  opacity?: number;
  behindBoxes?: boolean;
}

const DEFAULT_STAIN_POSITIONS: Array<{ x: number; y: number; rotation: number }> = [
  { x: 12, y: 16, rotation: -15 },
  { x: 58, y: 22, rotation: 24 },
  { x: 14, y: 72, rotation: 112 },
  { x: 54, y: 76, rotation: -48 },
  { x: 35, y: 82, rotation: 165 },
];

export function createCardBloodStain(index = 0): CardBloodStain {
  const pos = DEFAULT_STAIN_POSITIONS[index % DEFAULT_STAIN_POSITIONS.length];
  const glyph = BLOOD_STAIN_GLYPHS[index % BLOOD_STAIN_GLYPHS.length] ?? 'X';
  return {
    id: nanoid(),
    glyph,
    x: pos.x,
    y: pos.y,
    size: 26,
    rotation: pos.rotation,
    opacity: 0.85,
    behindBoxes: false,
  };
}

export interface NoteCard extends CardBase {
  type: 'note';
  number: number;
  story: string;
  effect: string;
  tag?: string;
  /** Optional custom front background image replacing the yellow/black warning stripes. */
  frontBg?: ImageRef;
  /** Optional decorative blood-stain splatters (WC_Rhesus_B_Bta glyphs) on the front face. */
  bloodStains?: CardBloodStain[];
  back: {
    kind: 'note';
    text?: string;
  };
}

export interface ObjectiveBadges {
  frontNumber: boolean;
  backNumber: boolean;
  backTileId: boolean;
}

export interface ObjectiveCard extends CardBase {
  type: 'objective';
  number: number;
  story: string;
  effect: string;
  tileName: string;
  tileColour: TileColour;
  /** Front crop, imageId = tile:<colour>/<tileName>. */
  art: ImageRef;
  /** Back crop, same imageId. */
  backArt: ImageRef;
  /** Optional decorative blood-stain splatters (WC_Rhesus_B_Bta glyphs) on the front face. */
  bloodStains?: CardBloodStain[];
  back: {
    /** White tag, dark condensed text (e.g. "XM1 – 7"). */
    codeLabel: string;
    /** White tag, red handwritten uppercase text, slight tilt (e.g. "SECURITY OFFICE"). */
    nameLabel: string;
  };
  /** Badge visibility; all default to true. */
  badges: ObjectiveBadges;
}

export type StudioCard = CharacterCard | ItemCard | SpawnCard | NoteCard | ObjectiveCard;

function baseFields(type: CardType, name: string, lang: CardLang = 'en'): CardBase {
  const now = Date.now();
  return {
    id: nanoid(),
    type,
    schemaVersion: CARD_SCHEMA_VERSION,
    name,
    createdAt: now,
    updatedAt: now,
    printQty: 1,
    lang,
  };
}

export function createCharacterCard(overrides: Partial<CharacterCard> = {}): CharacterCard {
  const base = baseFields('character', overrides.name ?? 'New Survivor', overrides.lang ?? 'en');
  const isKid = overrides.isKid ?? overrides.variant === 'kid';
  const defaultLives = isKid ? DEFAULT_KID_LIVES : DEFAULT_ADULT_LIVES;
  return {
    ...base,
    isKid,
    lives: overrides.lives ?? defaultLives,
    tint: '#3aa6c9',
    portrait: {
      ...emptyImageRef('builtin:images/cards/placeholders/survivor-placeholder.png'),
      x: 5.1,
      y: 1.9,
      scale: 2,
    },
    skills: {
      blue: [{ skillId: 'tactician', text: 'Tactician' }],
      yellow: [{ skillId: 'plus-1-action', text: '+1 Action' }],
      orange: [
        { skillId: 'plus-1-free-move-action', text: '+1 free Move Action' },
        { skillId: 'sidestep', text: 'Sidestep' },
      ],
      red: [
        { skillId: 'plus-1-free-move-action', text: '+1 free Move Action' },
        { skillId: 'plus-1-free-ranged-action', text: '+1 free Ranged Action' },
        { skillId: 'slippery', text: 'Slippery' },
      ],
    },
    back: {
      kind: 'skills',
    },
    ...overrides,
    type: 'character',
    schemaVersion: CARD_SCHEMA_VERSION,
  };
}

export function createItemCard(overrides: Partial<ItemCard> = {}): ItemCard {
  const base = baseFields('item', overrides.name ?? overrides.title ?? 'Pistol', overrides.lang ?? 'en');
  return {
    ...base,
    templateId: 'p20',
    color: 'blue',
    title: 'Pistol',
    art: emptyImageRef('builtin:images/items/pistol.png'),
    kind: 'weapon',
    weapon: {
      melee: false,
      ranged: true,
      rangeMin: 0,
      rangeMax: 1,
      dice: 1,
      accuracy: 4,
      damage: 1,
      noisyAttack: true,
      ammo: 'bullets',
      dual: true,
    },
    doors: { opens: false, noisy: false },
    text: '',
    back: 'default',
    ...overrides,
    type: 'item',
    schemaVersion: CARD_SCHEMA_VERSION,
  };
}

export function createSpawnCard(overrides: Partial<SpawnCard> = {}): SpawnCard {
  const base = baseFields('spawn', overrides.name ?? overrides.zombieType ?? 'Walkers', overrides.lang ?? 'en');
  return {
    ...base,
    layout: 'standard',
    number: '001',
    zombieType: 'Walkers',
    icon: 'none',
    art: emptyImageRef('builtin:images/cards/placeholders/zombie-placeholder.png'),
    rows: {
      blue: 1,
      yellow: 2,
      orange: 3,
      red: 4,
    },
    footer: '',
    rowStyle: 'A',
    back: 'default',
    ...overrides,
    type: 'spawn',
    schemaVersion: CARD_SCHEMA_VERSION,
  };
}

export function createNoteCard(overrides: Partial<NoteCard> = {}): NoteCard {
  const num = overrides.number ?? 1;
  const base = baseFields('note', overrides.name ?? `Note #${num}`, overrides.lang ?? 'en');
  return {
    ...base,
    number: num,
    story: '',
    effect: '',
    tag: 'M01',
    back: {
      kind: 'note',
      text: '',
    },
    ...overrides,
    type: 'note',
    schemaVersion: CARD_SCHEMA_VERSION,
  };
}

export function createObjectiveCard(overrides: Partial<ObjectiveCard> = {}): ObjectiveCard {
  const num = overrides.number ?? 1;
  const base = baseFields('objective', overrides.name ?? `Objective #${num}`, overrides.lang ?? 'en');
  const tileName = overrides.tileName ?? '1R';
  const tileColour: TileColour = overrides.tileColour ?? useAppSettingsStore.getState().tileColourMode;
  const imgId = tileImageId(tileColour, tileName);
  return {
    ...base,
    number: num,
    story: '',
    effect: '',
    tileName,
    tileColour,
    art: overrides.art ?? emptyImageRef(imgId),
    backArt: overrides.backArt ?? emptyImageRef(imgId),
    back: {
      codeLabel: '',
      nameLabel: '',
    },
    badges: {
      frontNumber: true,
      backNumber: true,
      backTileId: true,
    },
    ...overrides,
    type: 'objective',
    schemaVersion: CARD_SCHEMA_VERSION,
  };
}

export function createCardByType(type: CardType): StudioCard {
  switch (type) {
    case 'character':
      return createCharacterCard();
    case 'item':
      return createItemCard();
    case 'spawn':
      return createSpawnCard();
    case 'note':
      return createNoteCard();
    case 'objective':
      return createObjectiveCard();
  }
}

export function getCardFullSizeMm(type: CardType): { widthMm: number; heightMm: number; bleedMm: number } {
  const d = CARD_DIMENSIONS[type];
  return {
    widthMm: d.trimWidthMm + 2 * d.bleedMm,
    heightMm: d.trimHeightMm + 2 * d.bleedMm,
    bleedMm: d.bleedMm,
  };
}
