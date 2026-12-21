import { nanoid } from 'nanoid';
import {
  CARD_SCHEMA_VERSION,
  createCharacterCard,
  createItemCard,
  createNoteCard,
  createObjectiveCard,
  createSpawnCard,
  DEFAULT_ADULT_LIVES,
  DEFAULT_KID_LIVES,
  emptyImageRef,
  MAX_LIVES,
  MAX_SKILLS_PER_LEVEL,
  MIN_LIVES,
  resolveItemTemplateId,
  type CardLang,
  type CardType,
  type CharacterCard,
  type ImageRef,
  type ItemCard,
  type NoteCard,
  type ObjectiveCard,
  type SpawnCard,
  type StudioCard,
} from './types';
import { isKnownTileName, parseTileImageId, tileImageId, type TileColour } from './tileArt';
import { downloadText } from './downloadBlob';
import { collectCardImageIds } from './imageRefs';
import { getCardImageDataUrl, saveDataUrlCardImage } from '../../store/cardImageStore';

export { collectCardImageIds };

export class CardImportError extends Error {}

export interface CardExportEnvelope {
  kind: 'zc-card';
  schemaVersion: typeof CARD_SCHEMA_VERSION;
  card: StudioCard;
  images: Record<string, string>;
}

export interface CardLibraryExportEnvelope {
  kind: 'zc-card-library';
  schemaVersion: typeof CARD_SCHEMA_VERSION;
  cards: StudioCard[];
  images: Record<string, string>;
}

const VALID_TYPES = new Set<CardType>(['character', 'item', 'spawn', 'note', 'objective']);
const VALID_LANGS = new Set<CardLang>(['en', 'es', 'fr']);

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function normalizeImageRef(raw: unknown, fallback = ''): ImageRef {
  if (!raw || typeof raw !== 'object') return emptyImageRef(fallback);
  const r = raw as Partial<ImageRef>;
  return {
    imageId: typeof r.imageId === 'string' ? r.imageId : fallback,
    x: typeof r.x === 'number' && Number.isFinite(r.x) ? r.x : 0,
    y: typeof r.y === 'number' && Number.isFinite(r.y) ? r.y : 0,
    scale: typeof r.scale === 'number' && Number.isFinite(r.scale) && r.scale > 0 ? r.scale : 1,
    rotate: typeof r.rotate === 'number' && Number.isFinite(r.rotate) ? r.rotate : 0,
    flipX: Boolean(r.flipX),
  };
}

function normalizeSkillSlot(raw: unknown): { skillId?: string; text: string } {
  if (typeof raw === 'string') return { text: raw };
  if (!raw || typeof raw !== 'object') return { text: '' };
  const s = raw as { skillId?: unknown; text?: unknown };
  const out: { skillId?: string; text: string } = {
    text: typeof s.text === 'string' ? s.text : '',
  };
  if (typeof s.skillId === 'string' && s.skillId) out.skillId = s.skillId;
  return out;
}

function normalizeSingleCard(raw: unknown, usedIds: Set<string>): StudioCard {
  if (!raw || typeof raw !== 'object') {
    throw new CardImportError('Invalid card entry in JSON file.');
  }
  const c = raw as Record<string, unknown>;
  const type = c.type as CardType;
  if (!VALID_TYPES.has(type)) {
    throw new CardImportError(`Unsupported card type: ${String(c.type)}.`);
  }

  const now = Date.now();
  let id = typeof c.id === 'string' && c.id.trim() ? c.id.trim() : nanoid();
  if (usedIds.has(id)) {
    id = nanoid();
  }
  usedIds.add(id);

  const lang: CardLang = VALID_LANGS.has(c.lang as CardLang) ? (c.lang as CardLang) : 'en';
  const printQty = clampInt(c.printQty, 1, 99, 1);
  const createdAt = typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) ? c.createdAt : now;
  const updatedAt = typeof c.updatedAt === 'number' && Number.isFinite(c.updatedAt) ? c.updatedAt : now;
  const tags = Array.isArray(c.tags) ? c.tags.filter((t): t is string => typeof t === 'string') : undefined;

  const base = {
    id,
    schemaVersion: CARD_SCHEMA_VERSION as typeof CARD_SCHEMA_VERSION,
    name: typeof c.name === 'string' ? c.name : '',
    createdAt,
    updatedAt,
    printQty,
    lang,
    ...(tags && tags.length > 0 ? { tags } : {}),
  };

  if (type === 'character') {
    const d = createCharacterCard();
    const rawSkills = (c.skills ?? {}) as Record<string, unknown>;
    const normList = (val: unknown) =>
      Array.isArray(val) ? val.slice(0, MAX_SKILLS_PER_LEVEL).map(normalizeSkillSlot) : [];
    const rawBack = (c.back ?? {}) as Record<string, unknown>;
    const kind =
      rawBack.kind === 'plain' || rawBack.kind === 'bio' || rawBack.kind === 'skills'
        ? rawBack.kind
        : 'skills';
    const isKid = typeof c.isKid === 'boolean' ? c.isKid : c.variant === 'kid';
    const lives =
      typeof c.lives === 'number' && Number.isFinite(c.lives)
        ? Math.max(MIN_LIVES, Math.min(MAX_LIVES, Math.round(c.lives)))
        : isKid
          ? DEFAULT_KID_LIVES
          : DEFAULT_ADULT_LIVES;

    const card: CharacterCard = {
      ...d,
      ...base,
      type: 'character',
      name: base.name || d.name,
      isKid,
      lives,
      tint: typeof c.tint === 'string' && c.tint.trim() ? c.tint : d.tint,
      portrait: normalizeImageRef(c.portrait, ''),
      skills: {
        blue: normList(rawSkills.blue),
        yellow: normList(rawSkills.yellow),
        orange: normList(rawSkills.orange),
        red: normList(rawSkills.red),
      },
      back: {
        kind,
        ...(rawBack.portrait ? { portrait: normalizeImageRef(rawBack.portrait, '') } : {}),
        ...(Array.isArray(rawBack.skillNotes)
          ? {
              skillNotes: rawBack.skillNotes
                .filter((n): n is { title?: unknown; text?: unknown } => Boolean(n && typeof n === 'object'))
                .map((n) => ({
                  title: typeof n.title === 'string' ? n.title : '',
                  text: typeof n.text === 'string' ? n.text : '',
                })),
            }
          : {}),
        ...(typeof rawBack.bioText === 'string' ? { bioText: rawBack.bioText } : {}),
        ...(rawBack.customImage ? { customImage: normalizeImageRef(rawBack.customImage, '') } : {}),
      },
    };
    return card;
  }

  if (type === 'item') {
    const d = createItemCard();
    const color = c.color === 'grey' || c.color === 'red' || c.color === 'blue' ? c.color : 'blue';
    const kind = c.kind === 'item' ? 'item' : 'weapon';
    const rawWeapon = (c.weapon ?? {}) as Record<string, unknown>;
    const rawDoors = (c.doors ?? {}) as Record<string, unknown>;
    const back =
      c.back === 'military'
        ? ('military' as const)
        : c.back && typeof c.back === 'object' && 'customImage' in (c.back as Record<string, unknown>)
          ? { customImage: normalizeImageRef((c.back as { customImage: unknown }).customImage, '') }
          : ('default' as const);

    const rawWeapon2 = c.weapon2 && typeof c.weapon2 === 'object' ? (c.weapon2 as Record<string, unknown>) : null;
    const weapon2 = rawWeapon2
      ? {
          rangeMin: clampInt(rawWeapon2.rangeMin, 0, 9, 0),
          rangeMax: clampInt(rawWeapon2.rangeMax, 0, 9, 1),
          dice: clampInt(rawWeapon2.dice, 1, 12, 1),
          accuracy: clampInt(rawWeapon2.accuracy, 1, 6, 4),
          damage: clampInt(rawWeapon2.damage, 1, 9, 1),
        }
      : undefined;

    const card: ItemCard = {
      ...d,
      ...base,
      type: 'item',
      color,
      title: typeof c.title === 'string' ? c.title : base.name || d.title,
      name: base.name || (typeof c.title === 'string' ? c.title : d.name),
      art: normalizeImageRef(c.art, ''),
      kind,
      weapon:
        kind === 'weapon'
          ? {
              melee: Boolean(rawWeapon.melee),
              ranged: rawWeapon.ranged !== undefined ? Boolean(rawWeapon.ranged) : true,
              rangeMin: clampInt(rawWeapon.rangeMin, 0, 9, 0),
              rangeMax: clampInt(rawWeapon.rangeMax, 0, 9, 1),
              dice: clampInt(rawWeapon.dice, 1, 12, 1),
              accuracy: clampInt(rawWeapon.accuracy, 1, 6, 4),
              damage: clampInt(rawWeapon.damage, 1, 9, 1),
              noisyAttack: rawWeapon.noisyAttack !== undefined ? Boolean(rawWeapon.noisyAttack) : true,
              ...(rawWeapon.ammo === 'bullets' || rawWeapon.ammo === 'shells'
                ? { ammo: rawWeapon.ammo }
                : {}),
              dual: Boolean(rawWeapon.dual),
            }
          : undefined,
      ...(weapon2 ? { weapon2 } : {}),
      doors: { opens: Boolean(rawDoors.opens), noisy: Boolean(rawDoors.noisy) },
      text: typeof c.text === 'string' ? c.text : '',
      back,
    };
    card.templateId = resolveItemTemplateId({
      ...card,
      templateId: typeof c.templateId === 'string' ? c.templateId : undefined,
    });
    return card;
  }

  if (type === 'spawn') {
    const d = createSpawnCard();
    const layout =
      c.layout === 'rush' ||
      c.layout === 'extra' ||
      c.layout === 'abomination' ||
      c.layout === 'special' ||
      c.layout === 'standard'
        ? c.layout
        : 'standard';
    const rawRows = (c.rows ?? {}) as Record<string, unknown>;
    const normRow = (v: unknown, fallback: number | string): number | string =>
      typeof v === 'number' && Number.isFinite(v)
        ? v
        : typeof v === 'string'
          ? v
          : fallback;
    const back =
      c.back && typeof c.back === 'object' && 'customImage' in (c.back as Record<string, unknown>)
        ? { customImage: normalizeImageRef((c.back as { customImage: unknown }).customImage, '') }
        : ('default' as const);

    const card: SpawnCard = {
      ...d,
      ...base,
      type: 'spawn',
      layout,
      number: typeof c.number === 'string' ? c.number : '001',
      zombieType: typeof c.zombieType === 'string' ? c.zombieType : base.name || d.zombieType,
      name: base.name || (typeof c.zombieType === 'string' ? c.zombieType : d.name),
      ...(typeof c.specialName === 'string' ? { specialName: c.specialName } : {}),
      icon: c.icon === 'zombie' || c.icon === 'shooter' ? c.icon : 'none',
      art: normalizeImageRef(c.art, ''),
      rows: {
        blue: normRow(rawRows.blue, 1),
        yellow: normRow(rawRows.yellow, 2),
        orange: normRow(rawRows.orange, 3),
        red: normRow(rawRows.red, 4),
      },
      footer: typeof c.footer === 'string' ? c.footer : '',
      rowStyle: c.rowStyle === 'B' ? 'B' : 'A',
      back,
    };
    return card;
  }

  // Note card (including v1 'objective' cards migrated to 'note')
  const rawBack = (c.back ?? {}) as Record<string, unknown>;
  const isLegacyObjectiveAsNote =
    type === 'objective' &&
    (typeof c.schemaVersion !== 'number' || c.schemaVersion < 2 || rawBack.kind === 'note');

  const normBloodStains = Array.isArray(c.bloodStains)
    ? c.bloodStains
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => ({
          id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : nanoid(),
          glyph: typeof s.glyph === 'string' && s.glyph.length > 0 ? s.glyph : 'X',
          x: typeof s.x === 'number' && Number.isFinite(s.x) ? s.x : 10,
          y: typeof s.y === 'number' && Number.isFinite(s.y) ? s.y : 12,
          size: typeof s.size === 'number' && Number.isFinite(s.size) && s.size > 0 ? s.size : 26,
          rotation: typeof s.rotation === 'number' && Number.isFinite(s.rotation) ? s.rotation : 0,
          ...(typeof s.opacity === 'number' && Number.isFinite(s.opacity)
            ? { opacity: Math.max(0.1, Math.min(1, s.opacity)) }
            : {}),
          behindBoxes: Boolean(s.behindBoxes),
        }))
    : undefined;

  if (type === 'note' || isLegacyObjectiveAsNote) {
    const d = createNoteCard();
    const num =
      typeof c.number === 'number' && Number.isFinite(c.number) ? Math.max(1, Math.round(c.number)) : 1;
    const normFrontBg = c.frontBg ? normalizeImageRef(c.frontBg, '') : undefined;
    const legacyTitle = typeof c.title === 'string' && c.title.trim() ? c.title.trim() : '';
    const card: NoteCard = {
      ...d,
      ...base,
      type: 'note',
      number: num,
      name: base.name || legacyTitle || `Note #${num}`,
      story: typeof c.story === 'string' ? c.story : '',
      effect: typeof c.effect === 'string' ? c.effect : '',
      tag: typeof c.tag === 'string' ? c.tag : '',
      ...(normFrontBg && normFrontBg.imageId ? { frontBg: normFrontBg } : {}),
      ...(normBloodStains && normBloodStains.length > 0 ? { bloodStains: normBloodStains } : {}),
      back: {
        kind: 'note',
        text: typeof rawBack.text === 'string' ? rawBack.text : '',
      },
    };
    return card;
  }

  // v2 Objective card (tile-art card)
  const d = createObjectiveCard();
  const num =
    typeof c.number === 'number' && Number.isFinite(c.number) ? Math.max(1, Math.round(c.number)) : 1;
  const tileColour: TileColour = c.tileColour === 'vivid' || c.tileColour === 'faded' ? c.tileColour : d.tileColour;
  const tileName =
    typeof c.tileName === 'string' && isKnownTileName(c.tileName) ? c.tileName : '1R';
  const expectedImageId = tileImageId(tileColour, tileName);

  const normalizeTileArtRef = (raw: unknown): ImageRef => {
    const ref = normalizeImageRef(raw, expectedImageId);
    const parsed = parseTileImageId(ref.imageId);
    if (!parsed || !isKnownTileName(parsed.name)) {
      // Strip non-tile (idb:/data:/builtin:) or unknown tile refs
      return emptyImageRef(expectedImageId);
    }
    return { ...ref, imageId: expectedImageId };
  };

  const rawBadges = (c.badges ?? {}) as Record<string, unknown>;
  const card: ObjectiveCard = {
    ...d,
    ...base,
    type: 'objective',
    number: num,
    name: base.name || `Objective #${num}`,
    story: typeof c.story === 'string' ? c.story : '',
    effect: typeof c.effect === 'string' ? c.effect : '',
    tileName,
    tileColour,
    art: normalizeTileArtRef(c.art),
    backArt: normalizeTileArtRef(c.backArt),
    ...(normBloodStains && normBloodStains.length > 0 ? { bloodStains: normBloodStains } : {}),
    back: {
      codeLabel: typeof rawBack.codeLabel === 'string' ? rawBack.codeLabel : '',
      nameLabel: typeof rawBack.nameLabel === 'string' ? rawBack.nameLabel : '',
    },
    badges: {
      frontNumber: typeof rawBadges.frontNumber === 'boolean' ? rawBadges.frontNumber : true,
      backNumber: typeof rawBadges.backNumber === 'boolean' ? rawBadges.backNumber : true,
      backTileId: typeof rawBadges.backTileId === 'boolean' ? rawBadges.backTileId : true,
    },
  };
  return card;
}

/**
 * Normalises persisted IndexedDB cards, preserving valid IDs and skipping corrupt
 * entries instead of failing the whole library load.
 */
export function normalizeStoredCards(raw: unknown): StudioCard[] {
  if (!Array.isArray(raw)) return [];
  const usedIds = new Set<string>();
  const out: StudioCard[] = [];
  for (const entry of raw) {
    try {
      out.push(normalizeSingleCard(entry, usedIds));
    } catch (err) {
      console.warn('Skipping corrupt persisted card entry:', err);
    }
  }
  return out;
}

/**
 * Tolerantly parses either a single-card envelope (`zc-card`), a library envelope
 * (`zc-card-library`), or a raw card/array payload. Regenerates IDs on collision
 * with `existingIds` or duplicates within the imported file.
 */
export function parseCardJson(
  raw: unknown,
  existingIds: ReadonlySet<string> = new Set(),
): { cards: StudioCard[]; images: Record<string, string> } {
  if (!raw || typeof raw !== 'object') {
    throw new CardImportError('File does not contain valid card JSON.');
  }

  const obj = raw as Record<string, unknown>;
  const images: Record<string, string> = {};
  if (obj.images && typeof obj.images === 'object') {
    for (const [k, v] of Object.entries(obj.images as Record<string, unknown>)) {
      if (typeof v === 'string' && v.startsWith('data:')) {
        images[k] = v;
      }
    }
  }

  let rawCards: unknown[];
  if (obj.kind === 'zc-card') {
    if (!obj.card) throw new CardImportError('Card file is missing the "card" field.');
    rawCards = [obj.card];
  } else if (obj.kind === 'zc-card-library') {
    if (!Array.isArray(obj.cards)) throw new CardImportError('Card library file is missing its "cards" array.');
    rawCards = obj.cards;
  } else if (Array.isArray(raw)) {
    rawCards = raw;
  } else if (typeof obj.type === 'string') {
    rawCards = [obj];
  } else {
    throw new CardImportError('Unrecognized card JSON format.');
  }

  const usedIds = new Set(existingIds);
  const cards = rawCards.map((entry) => normalizeSingleCard(entry, usedIds));
  return { cards, images };
}

async function buildImagesMap(cards: StudioCard[]): Promise<Record<string, string>> {
  const ids = collectCardImageIds(cards);
  const images: Record<string, string> = {};
  for (const id of ids) {
    const dataUrl = await getCardImageDataUrl(id);
    if (dataUrl) images[id] = dataUrl;
  }
  return images;
}

export async function serializeCardExport(card: StudioCard): Promise<string> {
  const images = await buildImagesMap([card]);
  const envelope: CardExportEnvelope = {
    kind: 'zc-card',
    schemaVersion: CARD_SCHEMA_VERSION,
    card,
    images,
  };
  return JSON.stringify(envelope, null, 2);
}

export async function serializeLibraryExport(cards: StudioCard[]): Promise<string> {
  const images = await buildImagesMap(cards);
  const envelope: CardLibraryExportEnvelope = {
    kind: 'zc-card-library',
    schemaVersion: CARD_SCHEMA_VERSION,
    cards,
    images,
  };
  return JSON.stringify(envelope, null, 2);
}

function triggerDownload(content: string, filename: string, mime = 'application/json') {
  downloadText(content, filename, mime);
}

function safeSlug(s: string): string {
  return (s || 'card').trim().replace(/[^a-z0-9\-_]+/gi, '_').toLowerCase();
}

export async function downloadCardJson(card: StudioCard): Promise<void> {
  const json = await serializeCardExport(card);
  triggerDownload(json, `${card.type}-${safeSlug(card.name)}.json`);
}

export async function downloadCardLibraryJson(cards: StudioCard[], filename = 'card-library.json'): Promise<void> {
  const json = await serializeLibraryExport(cards);
  triggerDownload(json, filename);
}

export async function readCardJsonFile(
  file: File,
  existingIds: ReadonlySet<string>,
): Promise<StudioCard[]> {
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CardImportError('File is not valid JSON.');
  }
  const { cards, images } = parseCardJson(raw, existingIds);

  // Restore any inlined data URL images into IndexedDB
  for (const [imageId, dataUrl] of Object.entries(images)) {
    try {
      await saveDataUrlCardImage(dataUrl, imageId);
    } catch (err) {
      console.error('Failed to restore imported card image', imageId, err);
    }
  }
  return cards;
}
