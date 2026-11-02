/**
 * Every tile face the annotator (and the review API) knows: the 2nd-edition city tiles (1R..35V + the 1S..4S promo
 * tiles) and every `GENERATED_TILES` entry of the multi-game catalog. A face id is the tile image id
 * (`public/images/tiles/<id>.png`), e.g. `9R` or `classic-base-1R`.
 * Erasable TS with `.ts` specifiers: the Node scripts, the annotator's Vite middleware and the tests import it directly.
 */
import { GENERATED_TILES } from '../gameManifest.generated.ts';

export const TWO_E = '2e';

export interface CatalogFace {
  id: string;
  /** `2e` or a `GameId` of the multi-game catalog. */
  game: string;
  /** `base | zc | fh | rio | pariz | cbe2` for 2E, else the catalog expansion id. */
  expansion: string;
}

function expansion2e(n: number, promo: boolean): string {
  if (promo) return 'cbe2';
  if (n <= 9) return 'base';
  if (n <= 15) return 'zc';
  if (n <= 21) return 'fh';
  if (n <= 28) return 'rio';
  return 'pariz';
}

function build(): CatalogFace[] {
  const out: CatalogFace[] = [];
  for (let n = 1; n <= 35; n++) for (const s of ['R', 'V']) out.push({ id: `${n}${s}`, game: TWO_E, expansion: expansion2e(n, false) });
  for (let n = 1; n <= 4; n++) for (const s of ['R', 'V']) out.push({ id: `${n}S${s}`, game: TWO_E, expansion: 'cbe2' });
  for (const t of GENERATED_TILES) out.push({ id: t.id, game: t.game, expansion: t.expansionId });
  return out;
}

export const TILE_CATALOG: CatalogFace[] = build();
const KNOWN = new Set(TILE_CATALOG.map((f) => f.id));

/** True for a face the catalog knows (the strict allow-list of the review API). */
export const isKnownFace = (id: string): boolean => KNOWN.has(id);

/** Shape of any face id: a 2E tile or `<game>-<expansion>-<name>`. Used by the validator (no catalog needed). */
export const FACE_ID_RE = /^(?:(?:[1-9]|[12]\d|3[0-5])[RV]|[1-4]S[RV]|(?:classic|fantasy|scifi|aotd|western)(?:-[a-z0-9]+)+-\d+[A-Za-z]*)$/;
