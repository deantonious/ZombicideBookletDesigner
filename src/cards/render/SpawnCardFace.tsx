import { useId } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import type { SpawnCard, SpawnRowValue } from '../../data/cards/types';
import { useCardImageSrc } from '../../store/cardImageStore';
import { getCardStrings } from './cardStrings';
import { fitText } from './fitText';
import { wrapSvgText } from './wrapText';

const TPL = CARD_TEMPLATES.spawn;
const LOGO_IMG = CARD_TEMPLATES.character.images.logo;
const BACK_ZOMBIE_IMG = 'images/cards/spawn/back-zombie.png';
const BACK_ABOM_IMG = 'images/cards/spawn/back-abomination.png';
const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';
const FONT_BODY = 'Interstate, Overpass, Arial, sans-serif';
const HEADER_SLANT_DEG = -4.6;

const DANGER_COLORS = {
  red: '#ec1c24',
  orange: '#f37021',
  yellow: '#fecc00',
  blue: '#2ebcee',
} as const;

function parseNumericRowValue(val: SpawnRowValue): string | null {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  const trimmed = String(val).trim();
  const m = /^[×xX]?\s*(\d+)$/.exec(trimmed);
  return m ? m[1] : null;
}

function splitTwoLineHeader(title: string, fallbackSecondLine?: string): [string, string] {
  const clean = title.trim().toUpperCase();
  if (fallbackSecondLine && !clean.includes(fallbackSecondLine.toUpperCase())) {
    return [clean, fallbackSecondLine.toUpperCase()];
  }
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return [words[0], words.slice(1).join(' ')];
  }
  return [clean, fallbackSecondLine?.toUpperCase() ?? ''];
}

function SpawnBack({ card }: { card: SpawnCard }) {
  const uid = useId().replace(/:/g, '');
  const clipId = `spawn-back-${uid}`;
  const customBackSrc = useCardImageSrc(card.back !== 'default' ? card.back.customImage.imageId : undefined);
  const w = TPL.fullWidthMm;
  const h = TPL.fullHeightMm;

  if (customBackSrc && card.back !== 'default') {
    const r = card.back.customImage;
    return (
      <g clipPath={`url(#${clipId})`}>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={w} height={h} />
          </clipPath>
        </defs>
        <rect x={0} y={0} width={w} height={h} fill="#111" />
        <g transform={`translate(${w / 2 + r.x} ${h / 2 + r.y}) rotate(${r.rotate || 0}) scale(${(r.flipX ? -1 : 1) * (r.scale || 1)} ${r.scale || 1})`}>
          <image href={customBackSrc} x={-w / 2} y={-h / 2} width={w} height={h} preserveAspectRatio="xMidYMid slice" />
        </g>
      </g>
    );
  }

  const backImg = card.layout === 'abomination' ? BACK_ABOM_IMG : BACK_ZOMBIE_IMG;
  const logoW = 39;
  const logoH = 14;

  return (
    <g clipPath={`url(#${clipId})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={w} height={h} />
        </clipPath>
      </defs>
      <image href={assetUrl(backImg)} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />
      <image
        href={assetUrl(LOGO_IMG)}
        x={(w - logoW) / 2}
        y={46.5}
        width={logoW}
        height={logoH}
        preserveAspectRatio="xMidYMid meet"
      />
    </g>
  );
}

export function SpawnCardFace({ card, side }: { card: SpawnCard; side: 'front' | 'back' }) {
  const uid = useId().replace(/:/g, '');
  const clipId = `spawn-clip-${uid}`;
  const artSrc = useCardImageSrc(card.art.imageId);

  if (side === 'back') return <SpawnBack card={card} />;

  const w = TPL.fullWidthMm;
  const h = TPL.fullHeightMm;
  const strings = getCardStrings(card.lang);
  const isSpecial = card.layout === 'special';

  const bgKey =
    card.layout === 'rush'
      ? TPL.images['bg-rush']
      : card.layout === 'extra'
        ? TPL.images['bg-extra']
        : card.layout === 'abomination'
          ? TPL.images['bg-abomination']
          : TPL.images['bg-standard'];

  const topStripeKey =
    card.layout === 'rush'
      ? TPL.images['stripe-top-rush']
      : card.layout === 'extra'
        ? TPL.images['stripe-top-extra']
        : card.layout === 'abomination'
          ? TPL.images['stripe-top-abomination']
          : TPL.images['stripe-top-standard'];

  // Do NOT draw the giant black block stripe-bottom-abomination.png over danger rows!
  const bottomStripeKey =
    card.layout === 'rush'
      ? TPL.images['stripe-bottom-rush']
      : card.layout === 'extra'
        ? TPL.images['stripe-bottom-extra']
        : null;

  const isDarkHeader =
    card.layout === 'standard' || card.layout === 'abomination' || card.layout === 'special';
  const titleColor = isDarkHeader ? '#ffffff' : '#111111';
  const numColor =
    isDarkHeader ? '#8a8d91' : card.layout === 'rush' ? '#6e5b00' : '#7a1b1b';

  const rawTitle = (
    card.zombieType ||
    (card.layout === 'extra' ? strings.extraActivationTitle : strings.defaultZombieType)
  ).toUpperCase();
  const numText = card.number ? (card.number.startsWith('#') ? card.number : `#${card.number}`) : '';

  const defaultFooter =
    card.layout === 'rush'
      ? strings.spawnThenActivate
      : card.layout === 'extra'
        ? strings.oneExtraActivation
        : '';
  const footerText = (card.footer ?? '').trim() || defaultFooter;

  const rowOrder: Array<'red' | 'orange' | 'yellow' | 'blue'> = ['red', 'orange', 'yellow', 'blue'];
  const useStyleB = rowOrder.some((lvl) => (parseNumericRowValue(card.rows[lvl])?.length ?? 0) >= 2);
  const rowStylePrefix = useStyleB ? 'row-b-' : 'row-a-';
  const rowWhiteCenterX = useStyleB ? 36.35 : 35.11;

  // Header typography
  const singleTitleFit = fitText({
    text: rawTitle,
    maxWidthMm: 29.0,
    fontSizeMm: 5.8,
    minFontSizeMm: 2.5,
    fontFamily: FONT_COND,
    fontWeight: 700,
    letterSpacingEm: 0.015,
  });

  const twoLinePair =
    card.layout === 'rush'
      ? splitTwoLineHeader(rawTitle, strings.rushSuffix)
      : splitTwoLineHeader(rawTitle);

  const line1Fit = fitText({
    text: twoLinePair[0],
    maxWidthMm: 28.0,
    fontSizeMm: 5.4,
    minFontSizeMm: 2.4,
    fontFamily: FONT_COND,
    fontWeight: 700,
    letterSpacingEm: 0.015,
  });
  const line2Fit = twoLinePair[1]
    ? fitText({
        text: twoLinePair[1],
        maxWidthMm: 30.0,
        fontSizeMm: 5.2,
        minFontSizeMm: 2.3,
        fontFamily: FONT_COND,
        fontWeight: 700,
        letterSpacingEm: 0.015,
      })
    : null;

  // Artwork framing matching spawncards_1.png & spawncards_2.png
  const artCx = isSpecial ? 23.65 : 16.5;
  const artCy = isSpecial ? 35.5 : 39.5;
  const artW = isSpecial ? 43 : 38;
  const artH = 48;

  // Special Named Zombie bottom rules panel lines
  const specialNameUpper = (card.specialName ?? '').trim().toUpperCase();
  const specialRulesLines =
    isSpecial && (card.footer ?? '').trim()
      ? wrapSvgText({
          text: card.footer!.trim(),
          maxWidthMm: 37.5,
          fontSizeMm: 2.45,
          fontFamily: FONT_COND,
          fontWeight: 600,
          maxLines: 4,
        })
      : [];

  return (
    <g clipPath={`url(#${clipId})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={w} height={h} />
        </clipPath>
      </defs>

      {/* 1. Background */}
      <rect x={0} y={0} width={w} height={h} fill={card.layout === 'abomination' ? '#3a2222' : '#f4b942'} />
      <image href={assetUrl(bgKey)} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />

      {/* 2. Zombie artwork */}
      {artSrc && (
        <g
          transform={`translate(${artCx + card.art.x} ${artCy + card.art.y}) rotate(${card.art.rotate || 0}) scale(${(card.art.flipX ? -1 : 1) * (card.art.scale || 1)} ${card.art.scale || 1})`}
        >
          <image
            href={artSrc}
            x={-artW / 2}
            y={-artH / 2}
            width={artW}
            height={artH}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}

      {/* 3. Cleaned top header stripe */}
      <image href={assetUrl(topStripeKey)} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />

      {/* 4. Bottom stripe for Rush & Extra only */}
      {bottomStripeKey && (
        <image href={assetUrl(bottomStripeKey)} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />
      )}

      {/* 5. Optional top-right icon (Zombie / Shooter) */}
      {card.icon === 'zombie' && (
        <image href={assetUrl(TPL.images['icon-zombie'])} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />
      )}
      {card.icon === 'shooter' && (
        <image href={assetUrl(TPL.images['icon-shooter'])} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />
      )}

      {/* 6. Slanted Title & Card Number matching diagonal header */}
      {isDarkHeader ? (
        <text
          x={5.4}
          y={10.2}
          transform={`rotate(${HEADER_SLANT_DEG} 5.4 10.2)`}
          fill={titleColor}
          fontFamily={FONT_COND}
          fontWeight={700}
          fontSize={singleTitleFit.fontSizeMm}
          letterSpacing={`${singleTitleFit.letterSpacingEm}em`}
        >
          {rawTitle}
        </text>
      ) : (
        <g transform={`rotate(${HEADER_SLANT_DEG} 5.4 10.2)`}>
          <text
            x={5.4}
            y={8.4}
            fill={titleColor}
            fontFamily={FONT_COND}
            fontWeight={700}
            fontSize={line1Fit.fontSizeMm}
            letterSpacing={`${line1Fit.letterSpacingEm}em`}
          >
            {twoLinePair[0]}
          </text>
          {twoLinePair[1] && line2Fit && (
            <text
              x={5.4}
              y={13.4}
              fill={titleColor}
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={line2Fit.fontSizeMm}
              letterSpacing={`${line2Fit.letterSpacingEm}em`}
            >
              {twoLinePair[1]}
            </text>
          )}
        </g>
      )}
      {numText && (
        <text
          x={w - 5.2}
          y={7.6}
          transform={`rotate(${HEADER_SLANT_DEG} ${w - 5.2} 7.6)`}
          textAnchor="end"
          fill={numColor}
          fontFamily={FONT_COND}
          fontWeight={700}
          fontSize={2.7}
        >
          {numText}
        </text>
      )}

      {/* 7. Special Named Zombie angled black bottom panel (spawncards_2.png) */}
      {isSpecial ? (
        <g>
          <polygon points={`0,49.5 ${w},52.5 ${w},${h} 0,${h}`} fill="#111111" />
          {specialNameUpper && (
            <text
              x={w / 2}
              y={55.8}
              textAnchor="middle"
              fill="#ffffff"
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={
                fitText({
                  text: specialNameUpper,
                  maxWidthMm: 38.5,
                  fontSizeMm: 4.1,
                  minFontSizeMm: 2.2,
                  fontFamily: FONT_COND,
                  fontWeight: 700,
                }).fontSizeMm
              }
              letterSpacing="0.02em"
            >
              {specialNameUpper}
            </text>
          )}
          {specialRulesLines.map((line, i) => (
            <text
              key={i}
              x={w / 2}
              y={(specialNameUpper ? 59.2 : 55.6) + i * 2.85}
              textAnchor="middle"
              fill="#f4f4f2"
              fontFamily={FONT_COND}
              fontWeight={600}
              fontSize={2.45}
            >
              {line}
            </text>
          ))}
        </g>
      ) : (
        /* 7b. 4 Danger rows (Red top -> Orange -> Yellow -> Blue) */
        rowOrder.map((lvl) => {
          const rect = TPL.rows[lvl];
          const rawVal = card.rows[lvl];
          const text = typeof rawVal === 'number' ? `×${rawVal}` : String(rawVal).trim();

          if (card.layout === 'extra') {
            const ex = TPL.extraRowsX;
            const ew = w - ex;
            const fitted = fitText({
              text,
              maxWidthMm: ew - 6.8,
              fontSizeMm: 3.1,
              minFontSizeMm: 1.9,
              fontFamily: FONT_COND,
              fontWeight: 700,
            });
            return (
              <g key={lvl}>
                <rect x={ex - 0.6} y={rect.y + 0.5} width={ew + 0.6} height={rect.h - 0.8} fill="#111" />
                <rect x={ex} y={rect.y} width={ew} height={rect.h - 1.1} fill="#f8f8f6" />
                <rect x={w - 5.0} y={rect.y} width={5.0} height={rect.h - 1.1} fill={DANGER_COLORS[lvl]} />
                <text
                  x={ex + (ew - 5.0) / 2}
                  y={rect.y + (rect.h - 1.1) / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#111"
                  fontFamily={FONT_COND}
                  fontWeight={700}
                  fontSize={fitted.fontSizeMm}
                >
                  {text}
                </text>
              </g>
            );
          }

          const imgKey = `${rowStylePrefix}${lvl}` as keyof typeof TPL.images;
          const numericStr = parseNumericRowValue(rawVal);

          return (
            <g key={lvl}>
              <image
                href={assetUrl(TPL.images[imgKey])}
                x={0}
                y={0}
                width={w}
                height={h}
                preserveAspectRatio="none"
              />
              {numericStr !== null ? (
                <text
                  x={rowWhiteCenterX}
                  y={rect.y + rect.h * 0.77}
                  textAnchor="middle"
                  fill="#111111"
                  fontFamily={FONT_COND}
                  fontWeight={700}
                  fontSize={useStyleB ? 6.8 : 7.4}
                >
                  <tspan fontSize={(useStyleB ? 6.8 : 7.4) * 0.56}>x</tspan>
                  <tspan>{numericStr}</tspan>
                </text>
              ) : (
                <text
                  x={rowWhiteCenterX}
                  y={rect.y + rect.h * 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#111111"
                  fontFamily={FONT_COND}
                  fontWeight={700}
                  fontSize={
                    fitText({
                      text,
                      maxWidthMm: 8.6,
                      fontSizeMm: 4.5,
                      minFontSizeMm: 2.0,
                      fontFamily: FONT_COND,
                      fontWeight: 700,
                    }).fontSizeMm
                  }
                >
                  {text}
                </text>
              )}
            </g>
          );
        })
      )}

      {/* 8. Clean footer (Rush / Extra / optional Abomination bar) */}
      {!isSpecial && footerText && (
        card.layout === 'abomination' ? (
          <g>
            <rect x={0} y={59.0} width={w} height={h - 59.0} fill="#111111" />
            <text
              x={w / 2}
              y={62.2}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#f4f4f2"
              fontFamily={FONT_BODY}
              fontWeight={700}
              fontSize={
                fitText({
                  text: footerText,
                  maxWidthMm: 36,
                  fontSizeMm: 2.8,
                  minFontSizeMm: 1.8,
                  fontFamily: FONT_BODY,
                  fontWeight: 700,
                }).fontSizeMm
              }
            >
              {footerText}
            </text>
          </g>
        ) : (
          <text
            x={w / 2}
            y={61.6}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#111111"
            fontFamily={FONT_COND}
            fontWeight={700}
            fontSize={
              fitText({
                text: footerText,
                maxWidthMm: 36,
                fontSizeMm: 3.1,
                minFontSizeMm: 1.9,
                fontFamily: FONT_COND,
                fontWeight: 700,
              }).fontSizeMm
            }
          >
            {footerText}
          </text>
        )
      )}
    </g>
  );
}
