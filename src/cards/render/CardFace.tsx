import { forwardRef, useEffect, useState } from 'react';
import { CARD_DIMENSIONS, type StudioCard } from '../../data/cards/types';
import { CardGuides } from './CardGuides';
import { CharacterCardFace } from './CharacterCardFace';
import { clearFitTextCache } from './fitText';
import { type CardStainEditorProps } from './cardSvgParts';
import { ItemCardFace } from './ItemCardFace';
import { NoteCardFace } from './NoteCardFace';
import { ObjectiveCardFace } from './ObjectiveCardFace';
import { SpawnCardFace } from './SpawnCardFace';

export type CardSide = 'front' | 'back';

export interface CardFaceProps {
  card: StudioCard;
  side: CardSide;
  showGuides?: boolean;
  className?: string;
  stainEditor?: CardStainEditorProps;
}

// Module-level font-load listener so mounting many thumbnails does not clear
// the global fitText measurement cache on every mount.
let fontRevision = 0;
let fontListenerAttached = false;
const fontListeners = new Set<(rev: number) => void>();

function ensureFontListener(): void {
  if (fontListenerAttached) return;
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts) return;
  fontListenerAttached = true;
  const bump = () => {
    clearFitTextCache();
    fontRevision += 1;
    for (const fn of fontListeners) fn(fontRevision);
  };
  fonts.ready.then(bump).catch(() => {});
  fonts.addEventListener?.('loadingdone', bump);
}

/**
 * Single SVG source of truth per card face (viewBox in mm including 3 mm bleed).
 * Used identically for the live designer preview, PNG export, and PDF rasterization.
 */
export const CardFace = forwardRef<SVGSVGElement, CardFaceProps>(function CardFace(
  { card, side, showGuides = false, className, stainEditor },
  ref,
) {
  const dim = CARD_DIMENSIONS[card.type];
  const fullW = dim.trimWidthMm + 2 * dim.bleedMm;
  const fullH = dim.trimHeightMm + 2 * dim.bleedMm;
  const [fontRev, setFontRev] = useState(fontRevision);

  useEffect(() => {
    ensureFontListener();
    if (fontRev !== fontRevision) {
      setFontRev(fontRevision);
    }
    fontListeners.add(setFontRev);
    return () => {
      fontListeners.delete(setFontRev);
    };
  }, [fontRev]);

  return (
    <svg
      ref={ref}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${fullW} ${fullH}`}
      role="img"
      aria-label={`${card.name} (${side})`}
      data-font-rev={fontRev}
      style={{ display: 'block', width: '100%', height: 'auto' }}
    >
      {card.type === 'character' && <CharacterCardFace card={card} side={side} />}
      {card.type === 'item' && <ItemCardFace card={card} side={side} />}
      {card.type === 'spawn' && <SpawnCardFace card={card} side={side} />}
      {card.type === 'note' && (
        <NoteCardFace card={card} side={side} stainEditor={side === 'front' ? stainEditor : undefined} />
      )}
      {card.type === 'objective' && (
        <ObjectiveCardFace card={card} side={side} stainEditor={side === 'front' ? stainEditor : undefined} />
      )}
      {showGuides && (
        <CardGuides
          trimWidthMm={dim.trimWidthMm}
          trimHeightMm={dim.trimHeightMm}
          bleedMm={dim.bleedMm}
        />
      )}
    </svg>
  );
});
