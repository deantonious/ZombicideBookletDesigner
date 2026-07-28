import { useState, type DragEvent } from 'react';
import {
  TILE_NAMES,
  TOKEN_CATEGORIES,
  TOKEN_EXPANSIONS,
  tileImageUrl,
  tokenImageUrl,
  tileExpansion,
  defaultTokenScale,
  type Expansion,
} from '../../data/assetManifest';
import { GAMES, GENERATED_TILES, GENERATED_TOKENS, type GameId, type TokenCategoryId } from '../../data/gameManifest.generated';
import { tileDisplayCode } from '../../data/tileDisplay';
import { tileSizeRatio } from '../../data/tileShapeOverrides';
import { useTranslation } from '../../i18n/LocaleContext';
import { tokenDisplayName } from '../../i18n/tokenNames';
import { GRID_SIZE, EDITOR_ZOOM } from './useFabricCanvas';

/** Native HTML5 drag-and-drop payload dropped onto MapEditor's canvas -
 * placement is no longer click-to-add (see MapEditor's handleDrop), so this
 * component is a pure drag source with no store access of its own. */
export interface PickerDragPayload {
  kind: 'tile' | 'token';
  name: string;
}

export const PICKER_DRAG_MIME = 'application/x-zcb-picker-item';

// Maps each sub-section id (the synthetic 'tiles' section plus every
// TOKEN_CATEGORIES id) to its `tokens.category*` locale key - see the
// TokenCategory comment in assetManifest.ts. Used as section headings
// inside each expansion tab.
const SECTION_LABEL_KEYS: Record<string, string> = {
  tiles: 'tokens.categoryTiles',
  doors: 'tokens.categoryDoors',
  other: 'tokens.categoryOther',
  objectives: 'tokens.categoryObjectives',
  survivors: 'tokens.categorySurvivors',
  zombies: 'tokens.categoryZombies',
};

// The source boxes the tile/token art was extracted from - see
// TOKEN_EXPANSIONS/tileExpansion in assetManifest.ts for how each item is
// bucketed. Each tab shows its tiles, then one labeled sub-section per
// TOKEN_CATEGORIES entry that has at least one item for that expansion.
const EXPANSION_TABS: { id: Expansion; labelKey: string }[] = [
  { id: 'base', labelKey: 'tokens.expansionBase' },
  { id: 'zc', labelKey: 'tokens.expansionZC' },
  { id: 'fh', labelKey: 'tokens.expansionFH' },
  { id: 'rio', labelKey: 'tokens.expansionRio' },
  { id: 'pariz', labelKey: 'tokens.expansionPariz' },
  { id: 'cbe2', labelKey: 'tokens.expansionCBE2' },
];

// 'zombicide2e' keeps using the hand-typed TILE_NAMES/TOKEN_CATEGORIES/
// Expansion system above unchanged; every other game reads from the
// generated manifest (GAMES/GENERATED_TILES/GENERATED_TOKENS) - see
// gameManifest.generated.ts and CLAUDE.md's Empty-map placeholder-adjacent
// notes on why the two systems are kept separate rather than migrated.
export type AnyGameId = 'zombicide2e' | GameId;

const GAME_TABS: { id: AnyGameId; labelKey: string }[] = [
  { id: 'zombicide2e', labelKey: 'games.zombicide2e.label' },
  ...GAMES.map((g) => ({ id: g.id, labelKey: g.labelKey })),
];

// Same 5 category ids as TOKEN_CATEGORIES above (see TokenCategoryId in
// gameManifest.generated.ts) - reuses SECTION_LABEL_KEYS for the section
// headings so a generated game's picker sections read identically to the
// hand-typed one.
const TOKEN_CATEGORY_IDS: TokenCategoryId[] = ['doors', 'other', 'objectives', 'survivors', 'zombies'];

const LAST_GAME_STORAGE_KEY = 'zc-last-game';

function readLastGame(): AnyGameId {
  try {
    const stored = localStorage.getItem(LAST_GAME_STORAGE_KEY);
    if (stored && GAME_TABS.some((g) => g.id === stored)) return stored as AnyGameId;
  } catch {
    // localStorage may be unavailable (e.g. private browsing) - fall through.
  }
  return 'zombicide2e';
}

function firstExpansionFor(game: AnyGameId): string {
  if (game === 'zombicide2e') return EXPANSION_TABS[0].id;
  return GAMES.find((g) => g.id === game)!.expansions[0].id;
}

/**
 * The browser's default drag ghost is just a snapshot of the source `<img>`
 * at its picker CSS size (128px tiles / 64px tokens, both fixed regardless
 * of what's being dragged) - completely unrelated to how big the item
 * actually renders once dropped: a tile fills one GRID_SIZE cell at
 * `EDITOR_ZOOM * canvasScale` (which shrinks/grows with the modal's own
 * size), and a token is further scaled per-asset by `defaultTokenScale` to
 * normalize wildly different native art resolutions (see that function's
 * comment) down to a roughly-consistent on-map size. That mismatch is what
 * made dragging feel "wrong sized" - an item picked up as a fixed 64-128px
 * thumbnail could visibly grow or shrink the instant it landed. Building a
 * same-size ghost here (matching MapEditor's actual render math) and
 * centering it under the cursor - matching handleDrop, which always treats
 * the raw drop point as the new object's center - makes the drag preview a
 * true preview instead of a fixed-size stand-in.
 */
function handleDragStart(e: DragEvent<HTMLImageElement>, payload: PickerDragPayload, canvasScale: number) {
  e.dataTransfer.effectAllowed = 'copy';
  e.dataTransfer.setData(PICKER_DRAG_MIME, JSON.stringify(payload));

  const img = e.currentTarget;
  const totalZoom = EDITOR_ZOOM * canvasScale;
  const tileRatio = payload.kind === 'tile' ? tileSizeRatio(payload.name) : null;
  const displayW =
    payload.kind === 'tile'
      ? GRID_SIZE * tileRatio!.widthRatio * totalZoom
      : (img.naturalWidth || 1) * defaultTokenScale(payload.name) * totalZoom;
  const displayH =
    payload.kind === 'tile'
      ? GRID_SIZE * tileRatio!.heightRatio * totalZoom
      : (img.naturalHeight || 1) * defaultTokenScale(payload.name) * totalZoom;

  const ghost = img.cloneNode(false) as HTMLImageElement;
  ghost.className = '';
  ghost.style.position = 'fixed';
  ghost.style.top = '-9999px';
  ghost.style.left = '-9999px';
  ghost.style.width = `${displayW}px`;
  ghost.style.height = `${displayH}px`;
  ghost.style.objectFit = 'contain';
  document.body.appendChild(ghost);
  e.dataTransfer.setDragImage(ghost, displayW / 2, displayH / 2);
  // The browser snapshots the drag image synchronously during this event -
  // safe to discard the element right after, but not synchronously within
  // this same handler (some browsers grab the snapshot on the next tick).
  setTimeout(() => ghost.remove(), 0);
}

export function TilePicker({ canvasScale }: { canvasScale: number }) {
  const { t } = useTranslation();
  const [activeGame, setActiveGame] = useState<AnyGameId>(readLastGame);
  const [activeExpansion, setActiveExpansion] = useState<string>(() => firstExpansionFor(readLastGame()));

  // Selecting a game resets the expansion row to that game's own first tab
  // (each game has an entirely different expansion set) and persists the
  // choice as a plain UI preference - never written to Campaign/Mission
  // data, since tiles/tokens from different games can be freely mixed on
  // one map (the tabs are a pure browsing filter, not an enforcement rule).
  function handleGameChange(game: AnyGameId) {
    setActiveGame(game);
    setActiveExpansion(firstExpansionFor(game));
    try {
      localStorage.setItem(LAST_GAME_STORAGE_KEY, game);
    } catch {
      // ignore write failures (e.g. storage disabled)
    }
  }

  const expansionTabs =
    activeGame === 'zombicide2e' ? EXPANSION_TABS : GAMES.find((g) => g.id === activeGame)!.expansions;

  // Sections shown inside the active expansion tab: a 'tiles' section
  // first, then one per token category - only sections with at least one
  // matching item are kept, so e.g. Fort Hendrix has no Doors section.
  // 'zombicide2e' filters the existing hand-typed TILE_NAMES/
  // TOKEN_CATEGORIES exactly as before; every other game filters the
  // generated manifest instead - both feed the same rendering below.
  const sections =
    activeGame === 'zombicide2e'
      ? [
          {
            id: 'tiles',
            isTile: true,
            names: TILE_NAMES.filter((name) => tileExpansion(name) === activeExpansion),
          },
          ...TOKEN_CATEGORIES.map((category) => ({
            id: category.id,
            isTile: false,
            names: category.names.filter((name) => (TOKEN_EXPANSIONS[name] ?? []).includes(activeExpansion as Expansion)),
          })),
        ].filter((section) => section.names.length > 0)
      : [
          {
            id: 'tiles',
            isTile: true,
            names: GENERATED_TILES.filter((tile) => tile.game === activeGame && tile.expansionId === activeExpansion).map(
              (tile) => tile.id,
            ),
          },
          ...TOKEN_CATEGORY_IDS.map((categoryId) => ({
            id: categoryId,
            isTile: false,
            names: GENERATED_TOKENS.filter(
              (token) => token.game === activeGame && token.expansionId === activeExpansion && token.category === categoryId,
            ).map((token) => token.id),
          })),
        ].filter((section) => section.names.length > 0);

  return (
    <div className="tile-picker">
      <div className="tile-picker-tab-row">
        <div className="tile-picker-row-label">{t('tokens.gameLabel')}</div>
        <div className="tile-picker-tabs tile-picker-game-tabs">
          {GAME_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tile-picker-tab${tab.id === activeGame ? ' active' : ''}`}
              onClick={() => handleGameChange(tab.id)}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>
      </div>
      <div className="tile-picker-tab-row">
        <div className="tile-picker-row-label">{t('tokens.expansionLabel')}</div>
        <div className="tile-picker-tabs">
          {expansionTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tile-picker-tab${tab.id === activeExpansion ? ' active' : ''}`}
              onClick={() => setActiveExpansion(tab.id)}
            >
              {t(tab.labelKey)}
            </button>
          ))}
        </div>
      </div>
      <div className="tile-selector-panel">
        {sections.map((section) => (
          <div key={section.id} className="tile-selector-section">
            <div className="tile-selector-heading">{t(SECTION_LABEL_KEYS[section.id])}</div>
            <div className="tile-selector">
              {section.isTile
                ? section.names.map((tileName) => (
                    <img
                      key={tileName}
                      className="selectable-tile"
                      src={tileImageUrl(tileName)}
                      alt={tileDisplayCode(tileName)}
                      title={tileDisplayCode(tileName)}
                      draggable
                      onDragStart={(e) => handleDragStart(e, { kind: 'tile', name: tileName }, canvasScale)}
                    />
                  ))
                : section.names.map((tokenName) => (
                    <img
                      key={tokenName}
                      className="selectable-tile token-thumb"
                      src={tokenImageUrl(tokenName)}
                      alt={tokenDisplayName(tokenName, t)}
                      title={tokenDisplayName(tokenName, t)}
                      draggable
                      onDragStart={(e) => handleDragStart(e, { kind: 'token', name: tokenName }, canvasScale)}
                    />
                  ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
