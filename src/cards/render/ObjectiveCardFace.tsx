import { useId } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import { tileBadgeText } from '../../data/cards/tileArt';
import { tileSizeRatio } from '../../data/tileShapeOverrides';
import type { ImageRef, ObjectiveCard } from '../../data/cards/types';
import { useCardImageSrc } from '../../store/cardImageStore';
import {
  BloodStainPath,
  CardBadge,
  CardStainHandles,
  CardTagLabel,
  formatObjectiveBadgeNumber,
  RichSvgLine,
  type CardStainEditorProps,
} from './cardSvgParts';
import { layoutStoryEffectFront, OBJECTIVE_TILE_LAYOUT } from './objectiveLayout';

const TPL = CARD_TEMPLATES.objective;
const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';
const FONT_HAND = 'GorriSans, Overpass, Arial, sans-serif';

/** Art window inside the hazard-stripe frame (viewBox mm including 3 mm bleed). */
export const OBJECTIVE_WINDOW = {
  x: 6.4,
  y: 6.4,
  w: 56.2,
  h: 81.2,
} as const;

function TileArtLayer({
  tileName,
  artRef,
  src,
  clipId,
}: {
  tileName: string;
  artRef: ImageRef;
  src: string | null;
  clipId: string;
}) {
  const { x, y, w, h } = OBJECTIVE_WINDOW;
  const { widthRatio, heightRatio } = tileSizeRatio(tileName);
  const aspect = widthRatio / heightRatio;
  const imgH = Math.max(h, w / aspect);
  const imgW = imgH * aspect;
  const scale = artRef.scale || 1;
  const sx = (artRef.flipX ? -1 : 1) * scale;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return (
    <g clipPath={`url(#${clipId})`}>
      <rect x={x} y={y} width={w} height={h} fill="#181818" />
      {src && (
        <g transform={`translate(${cx + artRef.x} ${cy + artRef.y}) rotate(${artRef.rotate || 0}) scale(${sx} ${scale})`}>
          <image
            href={src}
            x={-imgW / 2}
            y={-imgH / 2}
            width={imgW}
            height={imgH}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}
    </g>
  );
}

/** Deterministic clip path for the black-only stripe tips extending past the straight yellow rect. */
function blackOverhangClipPath(x: number, y: number, w: number, h: number): string {
  const pad = 0.15;
  const outer = `M ${(x - pad).toFixed(2)} ${(y - pad).toFixed(2)} H ${(x + w + pad).toFixed(2)} V ${(y + h + pad).toFixed(2)} H ${(x - pad).toFixed(2)} Z`;
  const rand = (i: number) => {
    const v = Math.sin(31.7 + i * 91.37) * 43758.5453;
    return v - Math.floor(v);
  };
  const depth = (i: number) => 0.2 + rand(i) * 0.65;
  const pts: string[] = [];
  const xSteps = 36;
  const ySteps = 52;
  // Counter-clockwise inner subpath: top-left -> bottom-left -> bottom-right -> top-right
  for (let i = 0; i <= ySteps; i++) {
    const px = x + depth(i);
    const py = y + (h * i) / ySteps;
    pts.push(`${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  for (let i = 1; i <= xSteps; i++) {
    const px = x + (w * i) / xSteps;
    const py = y + h - depth(100 + i);
    pts.push(`${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  for (let i = ySteps - 1; i >= 0; i--) {
    const px = x + w - depth(200 + i);
    const py = y + (h * i) / ySteps;
    pts.push(`${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  for (let i = xSteps - 1; i >= 1; i--) {
    const px = x + (w * i) / xSteps;
    const py = y + depth(300 + i);
    pts.push(`${px.toFixed(2)} ${py.toFixed(2)}`);
  }
  const inner = `M ${pts[0]} L ${pts.slice(1).join(' L ')} Z`;
  return `${outer} ${inner}`;
}

function StripeFrame({
  frameClipId,
  overhangClipId,
  blackOnlyFilterId,
  fullW,
  fullH,
}: {
  frameClipId: string;
  overhangClipId: string;
  blackOnlyFilterId: string;
  fullW: number;
  fullH: number;
}) {
  const { x, y, w, h } = OBJECTIVE_WINDOW;
  return (
    <>
      <defs>
        <clipPath id={frameClipId} clipPathUnits="userSpaceOnUse">
          {/* Use both clipRule="evenodd" and opposite subpath winding so the window is punched out cleanly */}
          <path
            clipRule="evenodd"
            d={`M 0 0 H ${fullW} V ${fullH} H 0 Z M ${x} ${y} V ${y + h} H ${x + w} V ${y} Z`}
          />
        </clipPath>
        <filter
          id={blackOnlyFilterId}
          filterUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={fullW}
          height={fullH}
          colorInterpolationFilters="sRGB"
        >
          {/* Convert yellow (R≈0.957) to alpha 0 and black (R=0) to alpha 1 */}
          <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.15 0 0 0 1" />
        </filter>
        <clipPath id={overhangClipId} clipPathUnits="userSpaceOnUse">
          <path clipRule="evenodd" d={blackOverhangClipPath(x, y, w, h)} />
        </clipPath>
      </defs>
      {/* Layer 1: Straight yellow + black hazard border */}
      <image
        href={assetUrl(TPL.images['front-bg'])}
        x={0}
        y={0}
        width={fullW}
        height={fullH}
        preserveAspectRatio="none"
        clipPath={`url(#${frameClipId})`}
      />
      {/* Layer 2: Black-only diagonal stripes extending past the straight yellow edge into the tile art */}
      <image
        href={assetUrl(TPL.images['front-bg'])}
        x={0}
        y={0}
        width={fullW}
        height={fullH}
        preserveAspectRatio="none"
        filter={`url(#${blackOnlyFilterId})`}
        clipPath={`url(#${overhangClipId})`}
      />
    </>
  );
}

export function ObjectiveCardFace({
  card,
  side,
  stainEditor,
}: {
  card: ObjectiveCard;
  side: 'front' | 'back';
  stainEditor?: CardStainEditorProps;
}) {
  const uid = useId().replace(/:/g, '');
  const cardClipId = `obj-card-${uid}`;
  const winClipId = `obj-win-${uid}`;
  const frameClipId = `obj-frame-${uid}`;
  const overhangClipId = `obj-overhang-${uid}`;
  const blackOnlyFilterId = `obj-black-only-${uid}`;
  const w = TPL.fullWidthMm;
  const h = TPL.fullHeightMm;
  const win = OBJECTIVE_WINDOW;

  const frontArtSrc = useCardImageSrc(card.art.imageId);
  const backArtSrc = useCardImageSrc(card.backArt.imageId);
  const badgeNumText = formatObjectiveBadgeNumber(card.number);
  const badges = card.badges ?? { frontNumber: true, backNumber: true, backTileId: true };

  if (side === 'back') {
    const codeText = (card.back.codeLabel ?? '').trim();
    const nameText = (card.back.nameLabel ?? '').trim().toUpperCase();
    const tileCode = tileBadgeText(card.tileName);
    const codeY = 22.2;
    const nameY = codeText ? 28.6 : 25.5;

    return (
      <g clipPath={`url(#${cardClipId})`}>
        <defs>
          <clipPath id={cardClipId}>
            <rect x={0} y={0} width={w} height={h} />
          </clipPath>
          <clipPath id={winClipId}>
            <rect x={win.x} y={win.y} width={win.w} height={win.h} />
          </clipPath>
        </defs>

        <rect x={0} y={0} width={w} height={h} fill="#0e0e0e" />
        <TileArtLayer tileName={card.tileName} artRef={card.backArt} src={backArtSrc} clipId={winClipId} />

        {badges.backNumber && (
          <CardBadge
            text={badgeNumText}
            anchorX={win.x + win.w + 0.15}
            anchorY={win.y - 0.15}
            alignX="right"
            alignY="top"
            minWidthMm={9.8}
            heightMm={5.5}
          />
        )}

        {badges.backTileId && (
          <CardBadge
            text={tileCode}
            anchorX={win.x - 0.15}
            anchorY={win.y + win.h + 0.15}
            alignX="left"
            alignY="bottom"
            minWidthMm={9.8}
            heightMm={5.5}
          />
        )}

        <StripeFrame
          frameClipId={frameClipId}
          overhangClipId={overhangClipId}
          blackOnlyFilterId={blackOnlyFilterId}
          fullW={w}
          fullH={h}
        />

        {codeText && (
          <CardTagLabel
            text={codeText}
            centerX={w / 2}
            centerY={codeY}
            fill="#f1efe5"
            textFill="#262b2e"
            fontFamily={FONT_COND}
            fontWeight={700}
            fontSizeMm={3.5}
            minFontSizeMm={1.8}
            padXMm={2.6}
            heightMm={4.9}
            minWidthMm={14}
            maxWidthMm={win.w - 6}
            underline
            letterSpacingEm={0.02}
            seed={11}
          />
        )}

        {nameText && (
          <CardTagLabel
            text={nameText}
            centerX={w / 2}
            centerY={nameY}
            fill="#fbfaf6"
            textFill="#c8324a"
            fontFamily={FONT_HAND}
            fontWeight={400}
            fontSizeMm={3.7}
            minFontSizeMm={1.7}
            padXMm={3.0}
            heightMm={6.8}
            minWidthMm={18}
            maxWidthMm={win.w - 4}
            rotateDeg={-2.2}
            letterSpacingEm={0.01}
            seed={29}
          />
        )}
      </g>
    );
  }

  // FRONT: tile art inside stripe frame + torn story/effect boxes + number badge
  const layout = layoutStoryEffectFront(card.story ?? '', card.effect ?? '', OBJECTIVE_TILE_LAYOUT);
  const C = OBJECTIVE_TILE_LAYOUT;
  const stains = card.bloodStains ?? [];
  const behindStains = stains.filter((s) => s.behindBoxes);
  const overStains = stains.filter((s) => !s.behindBoxes);
  const effectImgW = 58.0;
  const effectImgX = win.x - (5.83 / 69) * effectImgW;

  return (
    <g clipPath={`url(#${cardClipId})`}>
      <defs>
        <clipPath id={cardClipId}>
          <rect x={0} y={0} width={w} height={h} />
        </clipPath>
        <clipPath id={winClipId}>
          <rect x={win.x} y={win.y} width={win.w} height={win.h} />
        </clipPath>
      </defs>

      <rect x={0} y={0} width={w} height={h} fill="#0e0e0e" />
      <TileArtLayer tileName={card.tileName} artRef={card.art} src={frontArtSrc} clipId={winClipId} />

      {behindStains.map((stain) => (
        <BloodStainPath key={stain.id} stain={stain} fill="#b51c17" />
      ))}

      {/* Paper boxes clipped to the art window width so the hazard border stays clean */}
      <g clipPath={`url(#${winClipId})`}>
        {layout.effectBottomY !== null && (
          <image
            href={assetUrl(TPL.images['front-effect-box'])}
            x={effectImgX}
            y={layout.effectBottomY - h}
            width={effectImgW}
            height={h}
            preserveAspectRatio="none"
          />
        )}

        <image
          href={assetUrl(TPL.images['front-story-box'])}
          x={win.x}
          y={layout.storyBottomY - h}
          width={57.5}
          height={h}
          preserveAspectRatio="none"
        />
      </g>

      {badges.frontNumber && (
        <CardBadge
          text={badgeNumText}
          anchorX={win.x - 0.15}
          anchorY={win.y + win.h + 0.15}
          alignX="left"
          alignY="bottom"
          minWidthMm={9.8}
          heightMm={5.5}
        />
      )}

      <StripeFrame
        frameClipId={frameClipId}
        overhangClipId={overhangClipId}
        blackOnlyFilterId={blackOnlyFilterId}
        fullW={w}
        fullH={h}
      />

      {overStains.map((stain) => (
        <BloodStainPath key={stain.id} stain={stain} fill="#c21f1a" />
      ))}

      {layout.storyRichLines.map((line, i) => (
        <RichSvgLine
          key={i}
          line={line}
          startX={line.bullet ? C.storyLeftX : C.storyCenterX - line.widthMm / 2}
          baselineY={C.storyTopY + layout.storyFontMm + i * layout.storyLineHMm}
          fontSizeMm={layout.storyFontMm}
          fontFamily={FONT_HAND}
          fill="#1b1b1b"
          baseWeight={400}
          boldWeight={700}
        />
      ))}

      {layout.effectRichLines.map((line, i) => (
        <RichSvgLine
          key={i}
          line={line}
          startX={C.effectLeftX}
          baselineY={layout.effectTopY + layout.effectFontMm + i * layout.effectLineHMm}
          fontSizeMm={layout.effectFontMm}
          fontFamily={FONT_COND}
          fill="#111111"
          baseWeight={400}
          boldWeight={700}
        />
      ))}

      {stainEditor && <CardStainHandles stains={stains} stainEditor={stainEditor} />}
    </g>
  );
}
