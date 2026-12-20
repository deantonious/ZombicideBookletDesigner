import type { ItemColor, ItemKind } from './types';

export type ItemDoorMode = 'none' | 'quiet' | 'noisy';
export type ItemAmmoMode = 'none' | 'bullets' | 'shells';
export type ItemAttackMode = 'none' | 'quiet' | 'noisy' | 'dual-row';
export type ItemRulesBox = 'none' | 'short' | 'tall';

export interface ItemTemplateFeatures {
  id: string;
  color: ItemColor;
  kind: ItemKind;
  door: ItemDoorMode;
  dual: boolean;
  ammo: ItemAmmoMode;
  attack: ItemAttackMode;
  rulesBox: ItemRulesBox;
}

export interface ItemAvailableFeatures {
  kinds: ItemKind[];
  doors: ItemDoorMode[];
  dualOptions: boolean[];
  ammos: ItemAmmoMode[];
  attacks: ItemAttackMode[];
  rulesBoxes: ItemRulesBox[];
}

export interface ItemTextBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Exact feature tuples for all 23 unique official Equipment front templates
 * from `ZCD -blank item cards - front.pdf`.
 */
export const ITEM_TEMPLATE_FEATURES: readonly ItemTemplateFeatures[] = [
  // Grey (Starting) — 4
  { id: 'p01', color: 'grey', kind: 'weapon', door: 'none', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p02', color: 'grey', kind: 'weapon', door: 'quiet', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p03', color: 'grey', kind: 'weapon', door: 'noisy', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p04', color: 'grey', kind: 'weapon', door: 'none', dual: true, ammo: 'bullets', attack: 'noisy', rulesBox: 'none' },

  // Red — 6
  { id: 'p06', color: 'red', kind: 'item', door: 'none', dual: false, ammo: 'none', attack: 'none', rulesBox: 'short' },
  { id: 'p07', color: 'red', kind: 'weapon', door: 'none', dual: false, ammo: 'bullets', attack: 'noisy', rulesBox: 'short' },
  { id: 'p08', color: 'red', kind: 'weapon', door: 'none', dual: false, ammo: 'shells', attack: 'noisy', rulesBox: 'none' },
  { id: 'p09', color: 'red', kind: 'weapon', door: 'none', dual: false, ammo: 'bullets', attack: 'dual-row', rulesBox: 'none' },
  { id: 'p10', color: 'red', kind: 'weapon', door: 'none', dual: false, ammo: 'shells', attack: 'dual-row', rulesBox: 'short' },
  { id: 'p11', color: 'red', kind: 'weapon', door: 'none', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },

  // Blue — 13
  { id: 'p12', color: 'blue', kind: 'item', door: 'none', dual: false, ammo: 'none', attack: 'none', rulesBox: 'short' },
  { id: 'p21', color: 'blue', kind: 'item', door: 'none', dual: false, ammo: 'none', attack: 'none', rulesBox: 'tall' },
  { id: 'p13', color: 'blue', kind: 'weapon', door: 'noisy', dual: false, ammo: 'none', attack: 'noisy', rulesBox: 'none' },
  { id: 'p14', color: 'blue', kind: 'weapon', door: 'quiet', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p15', color: 'blue', kind: 'weapon', door: 'noisy', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p16', color: 'blue', kind: 'weapon', door: 'none', dual: true, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p17', color: 'blue', kind: 'weapon', door: 'none', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'none' },
  { id: 'p19', color: 'blue', kind: 'weapon', door: 'none', dual: false, ammo: 'none', attack: 'noisy', rulesBox: 'short' },
  { id: 'p20', color: 'blue', kind: 'weapon', door: 'none', dual: true, ammo: 'bullets', attack: 'noisy', rulesBox: 'none' },
  { id: 'p22', color: 'blue', kind: 'weapon', door: 'none', dual: true, ammo: 'shells', attack: 'noisy', rulesBox: 'short' },
  { id: 'p23', color: 'blue', kind: 'weapon', door: 'none', dual: false, ammo: 'shells', attack: 'noisy', rulesBox: 'none' },
  { id: 'p24', color: 'blue', kind: 'weapon', door: 'none', dual: false, ammo: 'bullets', attack: 'noisy', rulesBox: 'short' },
  { id: 'p25', color: 'blue', kind: 'weapon', door: 'none', dual: false, ammo: 'none', attack: 'quiet', rulesBox: 'tall' },
];

const FEATURE_BY_ID = new Map<string, ItemTemplateFeatures>(
  ITEM_TEMPLATE_FEATURES.map((f) => [f.id, f]),
);

const P10_FALLBACK_TEXT_BOX: ItemTextBox = { x: 6.0, y: 58.6, w: 35.3, h: 5.9 };

const ATTACK_RANK: Record<ItemAttackMode, number> = {
  none: 0,
  quiet: 1,
  noisy: 2,
  'dual-row': 3,
};

const RULES_RANK: Record<ItemRulesBox, number> = {
  none: 0,
  short: 1,
  tall: 2,
};

function unique<T>(items: T[]): T[] {
  return Array.from(new Set(items));
}

export function getItemTemplateFeatures(templateId: string): ItemTemplateFeatures {
  return FEATURE_BY_ID.get(templateId) ?? ITEM_TEMPLATE_FEATURES[0];
}

/**
 * Returns the rules-text panel rectangle for an official item template.
 * Supplies the missing bottom red panel box for `p10` (matches `p07` visually).
 */
export function getItemTemplateTextBox(tpl: { id: string; textBox: ItemTextBox | null }): ItemTextBox | null {
  if (tpl.textBox) return tpl.textBox;
  if (tpl.id === 'p10') return P10_FALLBACK_TEXT_BOX;
  return null;
}

/**
 * Computes which feature options are valid from the current template so the UI
 * disables any combination that does not exist in the official template set.
 */
export function getAvailableItemFeatures(currentId: string): ItemAvailableFeatures {
  const cur = getItemTemplateFeatures(currentId);
  const sameColor = ITEM_TEMPLATE_FEATURES.filter((t) => t.color === cur.color);
  const kinds = unique(sameColor.map((t) => t.kind));
  const sameColorKind = sameColor.filter((t) => t.kind === cur.kind);

  // Tier 2: primary weapon traits (door, dual, ammo)
  const doorCandidates: ItemDoorMode[] = [];
  if (sameColorKind.some((t) => t.door === 'none')) doorCandidates.push('none');
  for (const mode of ['quiet', 'noisy'] as const) {
    if (
      sameColorKind.some(
        (t) =>
          t.door === mode &&
          (!cur.dual || t.dual) &&
          (cur.ammo === 'none' || t.ammo === cur.ammo),
      )
    ) {
      doorCandidates.push(mode);
    }
  }

  const dualOptions: boolean[] = [];
  if (sameColorKind.some((t) => !t.dual)) dualOptions.push(false);
  if (
    sameColorKind.some(
      (t) =>
        t.dual &&
        (cur.door === 'none' || t.door === cur.door) &&
        (cur.ammo === 'none' || t.ammo === cur.ammo),
    )
  ) {
    dualOptions.push(true);
  }

  const ammoCandidates: ItemAmmoMode[] = [];
  if (sameColorKind.some((t) => t.ammo === 'none')) ammoCandidates.push('none');
  for (const mode of ['bullets', 'shells'] as const) {
    if (
      sameColorKind.some(
        (t) =>
          t.ammo === mode &&
          (cur.door === 'none' || t.door === cur.door) &&
          (!cur.dual || t.dual),
      )
    ) {
      ammoCandidates.push(mode);
    }
  }

  // Tier 3: secondary traits (attack, rulesBox)
  const primaryMatch = sameColorKind.filter(
    (t) => t.door === cur.door && t.dual === cur.dual && t.ammo === cur.ammo,
  );
  const attacks = unique(primaryMatch.map((t) => t.attack));
  const rulesBoxes =
    cur.kind === 'item'
      ? unique(sameColorKind.map((t) => t.rulesBox))
      : unique(primaryMatch.filter((t) => t.attack === cur.attack).map((t) => t.rulesBox));

  return {
    kinds,
    doors: doorCandidates,
    dualOptions,
    ammos: ammoCandidates,
    attacks,
    rulesBoxes,
  };
}

function pickBestCandidate(
  cur: ItemTemplateFeatures,
  candidates: ItemTemplateFeatures[],
  preferDualRowPreservation = false,
): ItemTemplateFeatures {
  let best = candidates[0];
  let bestScore = -Infinity;

  for (const cand of candidates) {
    let score = 0;
    if (cand.kind === cur.kind) score += 1;
    if (cand.door === cur.door) score += 1;
    if (cand.dual === cur.dual) score += 1;
    if (cand.ammo === cur.ammo) score += 1;
    if (cand.attack === cur.attack) score += 1;
    if (cand.rulesBox === cur.rulesBox) score += 1;
    if (preferDualRowPreservation && (cand.attack === 'dual-row') === (cur.attack === 'dual-row')) {
      score += 2;
    }

    if (score > bestScore) {
      best = cand;
      bestScore = score;
    } else if (score === bestScore) {
      const candTie = ATTACK_RANK[cand.attack] * 10 + RULES_RANK[cand.rulesBox];
      const bestTie = ATTACK_RANK[best.attack] * 10 + RULES_RANK[best.rulesBox];
      if (candTie < bestTie || (candTie === bestTie && cand.id < best.id)) {
        best = cand;
      }
    }
  }

  return best;
}

function selectSingleItemFeature<K extends keyof Omit<ItemTemplateFeatures, 'id'>>(
  cur: ItemTemplateFeatures,
  key: K,
  value: ItemTemplateFeatures[K],
): ItemTemplateFeatures | null {
  const avail = getAvailableItemFeatures(cur.id);
  const sameColor = ITEM_TEMPLATE_FEATURES.filter((t) => t.color === cur.color);
  const sameColorKind = sameColor.filter((t) => t.kind === cur.kind);
  const primaryMatch = sameColorKind.filter(
    (t) => t.door === cur.door && t.dual === cur.dual && t.ammo === cur.ammo,
  );

  if (key === 'color') {
    const candidates = ITEM_TEMPLATE_FEATURES.filter((t) => t.color === value);
    return candidates.length > 0 ? pickBestCandidate(cur, candidates) : null;
  }

  if (key === 'kind') {
    const kindVal = value as ItemKind;
    if (!avail.kinds.includes(kindVal)) return null;
    const candidates = sameColor.filter((t) => t.kind === kindVal);
    return candidates.length > 0 ? pickBestCandidate(cur, candidates) : null;
  }

  if (key === 'door') {
    const doorVal = value as ItemDoorMode;
    if (!avail.doors.includes(doorVal)) return null;
    const candidates =
      doorVal === 'none'
        ? sameColorKind.filter((t) => t.door === 'none')
        : sameColorKind.filter(
            (t) =>
              t.door === doorVal &&
              (!cur.dual || t.dual) &&
              (cur.ammo === 'none' || t.ammo === cur.ammo),
          );
    return candidates.length > 0 ? pickBestCandidate(cur, candidates) : null;
  }

  if (key === 'dual') {
    const dualVal = value as boolean;
    if (!avail.dualOptions.includes(dualVal)) return null;
    const candidates = !dualVal
      ? sameColorKind.filter((t) => !t.dual)
      : sameColorKind.filter(
          (t) =>
            t.dual &&
            (cur.door === 'none' || t.door === cur.door) &&
            (cur.ammo === 'none' || t.ammo === cur.ammo),
        );
    return candidates.length > 0 ? pickBestCandidate(cur, candidates) : null;
  }

  if (key === 'ammo') {
    const ammoVal = value as ItemAmmoMode;
    if (!avail.ammos.includes(ammoVal)) return null;
    const candidates =
      ammoVal === 'none'
        ? sameColorKind.filter((t) => t.ammo === 'none')
        : sameColorKind.filter(
            (t) =>
              t.ammo === ammoVal &&
              (cur.door === 'none' || t.door === cur.door) &&
              (!cur.dual || t.dual),
          );
    return candidates.length > 0 ? pickBestCandidate(cur, candidates, true) : null;
  }

  if (key === 'attack') {
    const attackVal = value as ItemAttackMode;
    if (!avail.attacks.includes(attackVal)) return null;
    const candidates = primaryMatch.filter((t) => t.attack === attackVal);
    return candidates.length > 0 ? pickBestCandidate(cur, candidates) : null;
  }

  if (key === 'rulesBox') {
    const rulesVal = value as ItemRulesBox;
    if (!avail.rulesBoxes.includes(rulesVal)) return null;
    const candidates =
      cur.kind === 'item'
        ? sameColorKind.filter((t) => t.rulesBox === rulesVal)
        : primaryMatch.filter((t) => t.attack === cur.attack && t.rulesBox === rulesVal);
    return candidates.length > 0 ? pickBestCandidate(cur, candidates) : null;
  }

  return null;
}

const FEATURE_APPLY_ORDER: Array<keyof Omit<ItemTemplateFeatures, 'id'>> = [
  'color',
  'kind',
  'door',
  'dual',
  'ammo',
  'attack',
  'rulesBox',
];

/**
 * Transitions from `currentId` by applying `patch` strictly within the valid
 * official template constraint pool. Returns `null` if no valid transition exists.
 */
export function selectItemFeature(
  currentId: string,
  patch: Partial<Omit<ItemTemplateFeatures, 'id'>>,
): ItemTemplateFeatures | null {
  let next = getItemTemplateFeatures(currentId);
  for (const key of FEATURE_APPLY_ORDER) {
    const val = patch[key];
    if (val === undefined || val === next[key]) continue;
    const step = selectSingleItemFeature(next, key, val);
    if (!step) return null;
    next = step;
  }
  return next;
}
