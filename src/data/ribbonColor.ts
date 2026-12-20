import type { Campaign } from './types';

export const DEFAULT_RIBBON_SWATCH_HEX = '#FFCC01';
export const RIBBON_STAIN_MIN_CONTRAST = 2.5;

export interface RibbonPaletteEntry {
  id: string;
  label?: string;
  labelKey?: string;
  hex: string | undefined;
  swatchHex: string;
}

export const RIBBON_PALETTE: RibbonPaletteEntry[] = [
  { id: 'default', labelKey: 'campaign.ribbonColorDefault', hex: undefined, swatchHex: DEFAULT_RIBBON_SWATCH_HEX },
  { id: 'rio', label: 'Rio Z Janeiro', hex: '#1DAB4A', swatchHex: '#1DAB4A' },
  { id: 'paris', label: 'Paris', hex: '#217CB8', swatchHex: '#217CB8' },
  { id: 'washington', label: 'Washington Z.C.', hex: '#E53A41', swatchHex: '#E53A41' },
  { id: 'fort-hendrix', label: 'Fort Hendrix', hex: '#6D9547', swatchHex: '#6D9547' },
  { id: 'squid', label: 'Squid', hex: '#ED287F', swatchHex: '#ED287F' },
];

/**
 * Accepts `#abc`, `abc`, `#aabbcc`, `aabbcc` (case-insensitive, trimmed) and
 * returns normalized uppercase `#RRGGBB`, or `null` if invalid.
 */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const match = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed);
  if (!match) return null;
  const raw = match[1].toUpperCase();
  if (raw.length === 3) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`;
  }
  return `#${raw}`;
}

/**
 * Returns the validated uppercase `#RRGGBB` ribbon colour, or `undefined`
 * when absent or invalid so the theme default is kept untouched.
 */
export function resolveRibbonColor(campaign: Pick<Campaign, 'ribbonColor'>): string | undefined {
  if (typeof campaign.ribbonColor !== 'string') return undefined;
  return normalizeHex(campaign.ribbonColor) ?? undefined;
}

function channelToLinear(byte: number): number {
  const c = byte / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const normalized = normalizeHex(hex);
  if (!normalized) return 0;
  const r = parseInt(normalized.slice(1, 3), 16);
  const g = parseInt(normalized.slice(3, 5), 16);
  const b = parseInt(normalized.slice(5, 7), 16);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** WCAG 2.x contrast ratio between two hex colours (1..21). */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Returns the colour of the side-strip's blood-stain bullet separator.
 * Keeps the theme accent when no custom ribbon colour is set or when the
 * accent has sufficient contrast against the ribbon; otherwise turns white.
 */
export function ribbonStainColor(ribbonHex: string | undefined, accent: string): string {
  if (ribbonHex === undefined) return accent;
  return contrastRatio(accent, ribbonHex) < RIBBON_STAIN_MIN_CONTRAST ? '#FFFFFF' : accent;
}
