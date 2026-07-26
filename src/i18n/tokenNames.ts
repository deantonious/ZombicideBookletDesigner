import { objectiveCardIndex } from '../data/assetManifest';

type TFunction = (key: string, params?: Record<string, string | number>) => string;

/**
 * Localized display name for a token - objective cards interpolate their
 * number into a single `tokens.objectiveCard` string (see
 * objectiveCardIndex), everything else has its own `tokens.names.*` key
 * matching its raw asset-manifest id.
 */
export function tokenDisplayName(tokenName: string, t: TFunction): string {
  const cardIndex = objectiveCardIndex(tokenName);
  if (cardIndex !== null) return t('tokens.objectiveCard', { n: cardIndex });
  return t(`tokens.names.${tokenName}`);
}
