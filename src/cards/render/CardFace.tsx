import { forwardRef, useEffect, useState } from 'react';
import { CARD_DIMENSIONS, type StudioCard } from '../../data/cards/types';
import { CardGuides } from './CardGuides';
import { CharacterCardFace } from './CharacterCardFace';
import { clearFitTextCache } from './fitText';
import { ItemCardFace } from './ItemCardFace';
import { ObjectiveCardFace, type ObjectiveStainEditorProps } from './ObjectiveCardFace';
import { SpawnCardFace } from './SpawnCardFace';

export type CardSide = 'front' | 'back';

export interface CardFaceProps {
  card: StudioCard;
  side: CardSide;
  showGuides?: boolean;
  className?: string;
  stainEditor?: ObjectiveStainEditorProps;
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
  const [fontRev, setFontRev] = useState(0);

  useEffect(() => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts) return;
    let alive = true;
    const refresh = () => {
      if (!alive) return;
      clearFitTextCache();
      setFontRev((n) => n + 1);
    };
    fonts.ready.then(refresh).catch(() => {});
    fonts.addEventListener?.('loadingdone', refresh);
    return () => {
      alive = false;
      fonts.removeEventListener?.('loadingdone', refresh);
    };
  }, []);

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
