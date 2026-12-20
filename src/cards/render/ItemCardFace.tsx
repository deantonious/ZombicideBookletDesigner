import { useId } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import { getItemTemplateTextBox } from '../../data/cards/itemTemplates';
import { resolveItemTemplateId, type ItemCard } from '../../data/cards/types';
import { useCardImageSrc } from '../../store/cardImageStore';
import { wrapSvgText } from './wrapText';

const TPL = CARD_TEMPLATES.item;
const LOGO_IMG = CARD_TEMPLATES.character.images.logo;
const BACK_MILITARY_IMG = 'images/cards/item/back-military.png';
const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';
const FONT_BODY = 'Interstate, Overpass, Arial, sans-serif';

export type ItemTemplateDef = (typeof TPL.templates)[number];

const ITEM_TEMPLATE_BY_ID = new Map<string, ItemTemplateDef>(
  TPL.templates.map((t) => [t.id, t]),
);

function formatRange(min: number, max: number): string {
  return min === max ? `${min}` : `${min}-${max}`;
}

export function ItemCardFace({ card, side }: { card: ItemCard; side: 'front' | 'back' }) {
  const uid = useId().replace(/:/g, '');
  const clipId = `item-clip-${uid}`;
  const artSrc = useCardImageSrc(card.art.imageId);
  const customBackSrc = useCardImageSrc(typeof card.back === 'object' ? card.back.customImage.imageId : undefined);

  const w = TPL.fullWidthMm;
  const h = TPL.fullHeightMm;

  const tpl = ITEM_TEMPLATE_BY_ID.get(resolveItemTemplateId(card)) ?? TPL.templates[0];

  if (side === 'back') {
    if (customBackSrc && typeof card.back === 'object') {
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
    if (card.back === 'military') {
      const logoW = 40;
      const logoH = 14;
      return (
        <g clipPath={`url(#${clipId})`}>
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={w} height={h} />
            </clipPath>
          </defs>
          <image
            href={assetUrl(BACK_MILITARY_IMG)}
            x={0}
            y={0}
            width={w}
            height={h}
            preserveAspectRatio="none"
          />
          <image
            href={assetUrl(LOGO_IMG)}
            x={(w - logoW) / 2}
            y={28.5}
            width={logoW}
            height={logoH}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      );
    }
    return (
      <image
        href={assetUrl(TPL.backs[tpl.color])}
        x={0}
        y={0}
        width={w}
        height={h}
        preserveAspectRatio="none"
      />
    );
  }

  // Title: bold dark condensed uppercase directly on the official card sky (matching rulebook p.12)
  const upperTitle = (card.title || 'ITEM').toUpperCase();
  const titleLines = wrapSvgText({
    text: upperTitle,
    maxWidthMm: 36.5,
    fontSizeMm: 4.5,
    fontFamily: FONT_COND,
    fontWeight: 700,
    maxLines: 2,
  });

  // Fit rules text cleanly inside the official template's bottom panel textBox
  const textBox = getItemTemplateTextBox(tpl);
  let textLines: string[] = [];
  let textFontMm = 2.5;
  const rawText = (card.text ?? '').trim();
  if (textBox && rawText) {
    const minFont = 1.55;
    while (textFontMm >= minFont) {
      const lines = wrapSvgText({
        text: rawText,
        maxWidthMm: textBox.w,
        fontSizeMm: textFontMm,
        fontFamily: FONT_BODY,
        fontWeight: 700,
      });
      const neededH = lines.length * textFontMm * 1.2;
      if (neededH <= textBox.h || textFontMm <= minFont) {
        textLines = lines;
        break;
      }
      textFontMm = Math.round((textFontMm - 0.12) * 100) / 100;
    }
  }

  // Art box sized cleanly to the template's open window above stats/panel
  const artSize = Math.min(34, tpl.artBox.maxH * 1.05);

  return (
    <g clipPath={`url(#${clipId})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={w} height={h} />
        </clipPath>
      </defs>

      {/* 1. Complete official full-bleed template (zero cut overlays, zero invented icons!) */}
      <image
        href={assetUrl(tpl.image)}
        x={0}
        y={0}
        width={w}
        height={h}
        preserveAspectRatio="none"
      />

      {/* 2. Item artwork positioned inside the template's art window */}
      {artSrc && (
        <g
          transform={`translate(${w / 2 + card.art.x} ${tpl.artBox.centerY + card.art.y}) rotate(${card.art.rotate || 0}) scale(${(card.art.flipX ? -1 : 1) * (card.art.scale || 1)} ${card.art.scale || 1})`}
        >
          <image
            href={artSrc}
            x={-artSize / 2}
            y={-artSize / 2}
            width={artSize}
            height={artSize}
            preserveAspectRatio="xMidYMid meet"
          />
        </g>
      )}

      {/* 3. Bold black condensed title centered at the top (official 2E style) */}
      {titleLines.map((line, i) => (
        <text
          key={i}
          x={w / 2}
          y={(titleLines.length === 1 ? 8.6 : 7.2) + i * 4.4}
          textAnchor="middle"
          fill="#141414"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={0.45}
          paintOrder="stroke"
          fontFamily={FONT_COND}
          fontWeight={700}
          fontSize={4.5}
          letterSpacing="0.015em"
        >
          {line}
        </text>
      ))}

      {/* 4. Exact PDF-mapped weapon stats per row (1 or 2 attack rows) */}
      {tpl.statRows.map((row, rowIdx) => {
        const stats = rowIdx === 0 ? card.weapon : (card.weapon2 ?? card.weapon);
        if (!stats) return null;
        const rangeStr = formatRange(stats.rangeMin, stats.rangeMax);
        const isUpperRow = tpl.statRows.length === 2 && rowIdx === 0;
        const baseFont = isUpperRow ? 3.5 : 3.9;

        return (
          <g key={rowIdx}>
            <text
              x={row.range.x}
              y={row.range.y}
              textAnchor="middle"
              fill="#111111"
              stroke="#ffffff"
              strokeWidth={0.5}
              paintOrder="stroke"
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={rangeStr.length > 2 ? baseFont * 0.84 : baseFont}
            >
              {rangeStr}
            </text>
            <text
              x={row.dice.x}
              y={row.dice.y}
              textAnchor="middle"
              fill="#111111"
              stroke="#ffffff"
              strokeWidth={0.5}
              paintOrder="stroke"
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={baseFont}
            >
              {stats.dice}
            </text>
            <text
              x={row.accuracy.x}
              y={row.accuracy.y}
              textAnchor="middle"
              fill="#111111"
              stroke="#ffffff"
              strokeWidth={0.5}
              paintOrder="stroke"
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={baseFont * 0.92}
            >
              {stats.accuracy}+
            </text>
            <text
              x={row.damage.x}
              y={row.damage.y}
              textAnchor="middle"
              fill="#111111"
              stroke="#ffffff"
              strokeWidth={0.5}
              paintOrder="stroke"
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={baseFont}
            >
              {stats.damage}
            </text>
          </g>
        );
      })}

      {/* 5. Rules / traits text inside the official template's coloured bottom panel */}
      {textBox && textLines.length > 0 && (
        <g>
          {(() => {
            const lineH = textFontMm * 1.2;
            const totalH = textLines.length * lineH;
            const startY = textBox.y + Math.max(0, (textBox.h - totalH) / 2) + textFontMm * 0.9;
            return textLines.map((line, i) => (
              <text
                key={i}
                x={w / 2}
                y={startY + i * lineH}
                textAnchor="middle"
                fill="#111111"
                fontFamily={FONT_BODY}
                fontWeight={700}
                fontSize={textFontMm}
              >
                {line}
              </text>
            ));
          })()}
        </g>
      )}
    </g>
  );
}
