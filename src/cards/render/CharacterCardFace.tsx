import { useId } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import { deriveCharacterSkillNotes } from '../../data/cards/skills';
import {
  DEFAULT_ADULT_LIVES,
  DEFAULT_KID_LIVES,
  MAX_LIVES,
  MIN_LIVES,
  type CharacterCard,
  type ImageRef,
} from '../../data/cards/types';
import { useCardImageSrc } from '../../store/cardImageStore';
import { computeHpTrackLayout } from './characterHpTrack';
import { fitText } from './fitText';
import { wrapSvgText } from './wrapText';

const TPL = CARD_TEMPLATES.character;
const BAR_PAD_MM = 2.4;
const BAR_CAP_MM = 1.6;
const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';
const FONT_BODY = 'Interstate, Overpass, Arial, sans-serif';

const BAR_IMAGES = {
  blue: TPL.images.barBlue,
  yellow: TPL.images.barYellow,
  orange: TPL.images.barOrange,
  red: TPL.images.barRed,
} as const;

type DangerLevel = keyof typeof BAR_IMAGES;

function PortraitImage({
  imgRef,
  src,
  centerX,
  centerY,
  baseHeightMm,
  mirrorDefault = false,
}: {
  imgRef: ImageRef;
  src: string;
  centerX: number;
  centerY: number;
  baseHeightMm: number;
  mirrorDefault?: boolean;
}) {
  const tx = centerX + imgRef.x;
  const ty = centerY + imgRef.y;
  const scale = imgRef.scale || 1;
  const sx = (mirrorDefault ? -1 : 1) * (imgRef.flipX ? -1 : 1) * scale;
  const sy = scale;
  const halfH = baseHeightMm / 2;
  const halfW = baseHeightMm / 2;

  return (
    <g transform={`translate(${tx} ${ty}) rotate(${imgRef.rotate || 0}) scale(${sx} ${sy})`}>
      <image
        href={src}
        x={-halfW}
        y={-halfH}
        width={baseHeightMm}
        height={baseHeightMm}
        preserveAspectRatio="xMidYMid meet"
      />
    </g>
  );
}

function CharacterFront({ card }: { card: CharacterCard }) {
  const uid = useId().replace(/:/g, '');
  const clipCardId = `char-card-${uid}`;

  const isKid = typeof card.isKid === 'boolean' ? card.isKid : card.variant === 'kid';
  const rawLives = typeof card.lives === 'number' && Number.isFinite(card.lives)
    ? card.lives
    : isKid
      ? DEFAULT_KID_LIVES
      : DEFAULT_ADULT_LIVES;
  const lives = Math.max(MIN_LIVES, Math.min(MAX_LIVES, Math.round(rawLives)));

  const cleanHref = assetUrl(TPL.images.clean);
  const headerHref = assetUrl(TPL.images.header);
  const kidBadgeHref = assetUrl(TPL.images.kidBadge);
  const redBoxHref = assetUrl(TPL.images.hpBoxRed);
  const skullHref = assetUrl(TPL.images.hpSkull);
  const portraitSrc = useCardImageSrc(card.portrait.imageId);

  const upperName = (card.name || 'SURVIVOR').toUpperCase();
  const diagAngle = TPL.headerDiag.angleDeg;

  const nameFit = fitText({
    text: upperName,
    maxWidthMm: isKid ? TPL.nameSlot.maxWKid : TPL.nameSlot.maxW,
    fontSizeMm: 7.4,
    minFontSizeMm: 3.4,
    fontFamily: FONT_COND,
    fontWeight: 700,
    letterSpacingEm: 0.01,
  });

  const watermarkFit = fitText({
    text: upperName,
    maxWidthMm: 92,
    fontSizeMm: 16.5,
    minFontSizeMm: 8.5,
    fontFamily: FONT_COND,
    fontWeight: 700,
    letterSpacingEm: 0.02,
  });

  // Flatten variable N skills per level in danger order
  const orderedLevels: DangerLevel[] = ['blue', 'yellow', 'orange', 'red'];
  const skillEntries: Array<{ level: DangerLevel; text: string }> = [];
  for (const lvl of orderedLevels) {
    const slots = card.skills[lvl] ?? [];
    for (const slot of slots) {
      skillEntries.push({ level: lvl, text: slot?.text ?? '' });
    }
  }

  // Dynamic vertical spacing: matches official 7-skill layout 1:1 when count <= 7
  const yStart = TPL.skillBars[0]?.y ?? 22.85;
  const yMaxBottom = 76.2;
  const availableH = yMaxBottom - yStart;
  const count = skillEntries.length;
  const officialBarH = TPL.skillBars[0]?.h ?? 4.91;
  const officialStep = 7.7;

  const barStep = count <= 7 ? officialStep : availableH / count;
  const barH = count <= 7 ? officialBarH : Math.max(2.6, Math.min(officialBarH, barStep * 0.72));
  const spriteH = barH * 1.24; // preserves drop shadow cleanly
  const spriteW = 46.8;

  // Dynamic Lives / Health track (1..6 red boxes above bottom skull box)
  const hp = computeHpTrackLayout(lives);

  return (
    <g clipPath={`url(#${clipCardId})`}>
      <defs>
        <clipPath id={clipCardId}>
          <rect x={0} y={0} width={TPL.fullWidthMm} height={TPL.fullHeightMm} />
        </clipPath>
      </defs>

      {/* 1. True full-bleed clean background (zero baked bars/HP/white border) */}
      <image
        href={cleanHref}
        x={0}
        y={0}
        width={TPL.fullWidthMm}
        height={TPL.fullHeightMm}
        preserveAspectRatio="none"
      />

      {/* 2. Authentic white grunge header banner + dark diagonal line */}
      <image
        href={headerHref}
        x={0}
        y={0}
        width={TPL.fullWidthMm}
        height={TPL.fullHeightMm}
        preserveAspectRatio="none"
      />

      {/* 3. Giant translucent survivor name watermark across header */}
      <g transform={`translate(47 13.5) rotate(${diagAngle})`}>
        <text
          x={0}
          y={4.5}
          textAnchor="middle"
          fill={card.tint}
          opacity={0.42}
          fontFamily={FONT_COND}
          fontWeight={700}
          fontSize={watermarkFit.fontSizeMm}
          letterSpacing={`${watermarkFit.letterSpacingEm}em`}
        >
          {upperName}
        </text>
      </g>

      {/* 4. Portrait cutout overlapping header diagonal */}
      {portraitSrc && (
        <PortraitImage
          imgRef={card.portrait}
          src={portraitSrc}
          centerX={63}
          centerY={46}
          baseHeightMm={68}
        />
      )}

      {/* 5. Survivor name in bold black condensed caps across header */}
      <g transform={`translate(${TPL.nameSlot.x} ${TPL.nameSlot.baselineY}) rotate(${diagAngle})`}>
        <text
          x={0}
          y={0}
          fill="#111111"
          fontFamily={FONT_COND}
          fontWeight={700}
          fontSize={nameFit.fontSizeMm}
          letterSpacing={`${nameFit.letterSpacingEm}em`}
        >
          {upperName}
        </text>
      </g>

      {/* 6. Dynamic N skill bars per level (above portrait, full left bleed) */}
      {skillEntries.map((entry, i) => {
        const y = yStart + i * barStep;
        const label = entry.text.trim().toUpperCase();
        const maxFont = Math.min(3.1, barH * 0.63);
        const minFont = Math.min(maxFont, Math.max(1.5, barH * 0.36));
        const fitted = label
          ? fitText({
              text: label,
              maxWidthMm: TPL.skillBarTextWidthMm,
              fontSizeMm: maxFont,
              minFontSizeMm: minFont,
              fontFamily: FONT_COND,
              fontWeight: 700,
              letterSpacingEm: 0.01,
            })
          : null;
        const textX = TPL.skillBarTextLeftMm + 1.1;
        const barW =
          label && fitted
            ? Math.min(spriteW, Math.max(textX + 6, textX + fitted.measuredWidthMm + BAR_PAD_MM))
            : spriteW;
        const barHref = assetUrl(BAR_IMAGES[entry.level]);
        const barY = y - 0.35;
        const bodyId = `skill-${uid}-${i}-body`;
        const capId = `skill-${uid}-${i}-cap`;
        return (
          <g key={i}>
            {barW >= spriteW ? (
              <image
                href={barHref}
                x={0}
                y={barY}
                width={spriteW}
                height={spriteH}
                preserveAspectRatio="none"
              />
            ) : (
              <>
                <defs>
                  <clipPath id={bodyId}>
                    <rect x={0} y={barY} width={barW - BAR_CAP_MM + 0.02} height={spriteH} />
                  </clipPath>
                  <clipPath id={capId}>
                    <rect x={barW - BAR_CAP_MM} y={barY} width={BAR_CAP_MM} height={spriteH} />
                  </clipPath>
                </defs>
                <image
                  href={barHref}
                  x={0}
                  y={barY}
                  width={spriteW}
                  height={spriteH}
                  preserveAspectRatio="none"
                  clipPath={`url(#${bodyId})`}
                />
                <image
                  href={barHref}
                  x={barW - spriteW}
                  y={barY}
                  width={spriteW}
                  height={spriteH}
                  preserveAspectRatio="none"
                  clipPath={`url(#${capId})`}
                />
              </>
            )}
            {label && fitted && (
              <text
                x={textX}
                y={y + barH * 0.5 + fitted.fontSizeMm * 0.34}
                fill="#141414"
                fontFamily={FONT_COND}
                fontWeight={700}
                fontSize={fitted.fontSizeMm}
                letterSpacing={`${fitted.letterSpacingEm}em`}
              >
                {label}
              </text>
            )}
          </g>
        );
      })}

      {/* 7. Dynamic Lives / Health Track (1..6 red boxes + skull, right-edge notch into bleed) */}
      {Array.from({ length: hp.totalBoxes }).map((_, idx) => {
        const isSkull = idx === hp.totalBoxes - 1;
        const value = lives - idx;
        const y = hp.startY + idx * hp.step;
        const tickY = y + hp.boxH * 0.36;
        const tickH = Math.max(1.1 * hp.scale, hp.boxH * 0.28);
        const boxRight = hp.drawX + hp.boxW;

        return (
          <g key={idx}>
            {/* Shadow + white right-edge tick notch extending into full right bleed */}
            <rect x={boxRight + 0.6 * hp.scale} y={tickY + 0.35 * hp.scale} width={TPL.fullWidthMm - boxRight} height={tickH} fill="#141414" />
            <rect x={boxRight + 0.8 * hp.scale} y={tickY} width={TPL.fullWidthMm - boxRight} height={tickH} fill="#f7f7f5" />

            <image
              href={isSkull ? skullHref : redBoxHref}
              x={hp.drawX - 0.45 * hp.scale}
              y={y - 0.1 * hp.scale}
              width={hp.boxW + 0.8 * hp.scale}
              height={hp.boxH + 0.55 * hp.scale}
              preserveAspectRatio="none"
            />
            {!isSkull && (
              <text
                x={hp.drawX + hp.boxW * 0.52}
                y={y + hp.boxH * 0.52 + hp.boxH * 0.24}
                textAnchor="middle"
                fill="#ffffff"
                fontFamily={FONT_COND}
                fontWeight={700}
                fontSize={hp.boxH * 0.68}
              >
                {value}
              </text>
            )}
          </g>
        );
      })}

      {/* 8. Toggleable Kid icon superposed over the character & header diagonal */}
      {isKid && (
        <image
          href={kidBadgeHref}
          x={TPL.kidBadgeRect.x}
          y={TPL.kidBadgeRect.y}
          width={TPL.kidBadgeRect.w}
          height={TPL.kidBadgeRect.h}
          preserveAspectRatio="xMidYMid meet"
        />
      )}
    </g>
  );
}

function HazardStripe({ y, height, width }: { y: number; height: number; width: number }) {
  const stripeW = 4.2;
  const count = Math.ceil((width + height) / (stripeW * 2)) + 6;
  const rects = [];
  for (let i = -10; i < count; i++) {
    const x = i * stripeW * 2;
    rects.push(
      <polygon
        key={i}
        points={`${x},${y + height} ${x + stripeW},${y + height} ${x + stripeW + height},${y} ${x + height},${y}`}
        fill="#111111"
      />,
    );
  }
  return (
    <g>
      <rect x={0} y={y} width={width} height={height} fill="#fecc00" />
      {rects}
    </g>
  );
}

function NameWatermarkWall({ name, tint, width, height }: { name: string; tint: string; width: number; height: number }) {
  const upper = (name || 'SURVIVOR').toUpperCase();
  const rows = [];
  for (let r = 0; r < 10; r++) {
    const y = r * 9.2 + 5;
    const shift = (r % 2) * -8;
    const fontSize = r % 3 === 0 ? 7.6 : r % 3 === 1 ? 5.6 : 6.4;
    const text = `${upper}  ${upper}  ${upper}`;
    rows.push(
      <text
        key={r}
        x={shift}
        y={y}
        fill={tint}
        opacity={r % 2 === 0 ? 0.52 : 0.34}
        fontFamily={FONT_COND}
        fontWeight={700}
        fontSize={fontSize}
        letterSpacing="0.02em"
      >
        {text}
      </text>,
    );
  }
  return (
    <g>
      <rect x={0} y={0} width={width} height={height} fill="#f4f4f2" />
      <rect x={0} y={0} width={width} height={height} fill={tint} opacity={0.14} />
      {rows}
    </g>
  );
}

// Biohazard watermark (public/images/bio.svg) on the Survivor card back, in mm.
const BIO_ASPECT = 3488 / 3301;

function BiohazardMark({ cx, cy, width, opacity }: { cx: number; cy: number; width: number; opacity?: number }) {
  const height = width * BIO_ASPECT;
  return (
    <image
      href={assetUrl('images/bio.svg')}
      x={cx - width / 2}
      y={cy - height / 2}
      width={width}
      height={height}
      opacity={opacity}
      preserveAspectRatio="xMidYMid meet"
    />
  );
}

function CharacterBack({ card }: { card: CharacterCard }) {
  const uid = useId().replace(/:/g, '');
  const clipId = `char-back-${uid}`;
  const clipHazardId = `char-hz-${uid}`;
  const clipPanelId = `char-panel-${uid}`;
  const backPortraitRef = card.back.portrait ?? card.portrait;
  const backPortraitSrc = useCardImageSrc(backPortraitRef.imageId);
  const customBackSrc = useCardImageSrc(card.back.customImage?.imageId);
  const logoHref = assetUrl(TPL.images.logo);

  const w = TPL.fullWidthMm;
  const h = TPL.fullHeightMm;

  if (customBackSrc && card.back.customImage) {
    return (
      <g clipPath={`url(#${clipId})`}>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={w} height={h} />
          </clipPath>
        </defs>
        <rect x={0} y={0} width={w} height={h} fill="#111" />
        <PortraitImage
          imgRef={card.back.customImage}
          src={customBackSrc}
          centerX={w / 2}
          centerY={h / 2}
          baseHeightMm={h}
        />
      </g>
    );
  }

  const hazardY = h - 7.4;
  const hazardH = 7.4;

  if (card.back.kind === 'plain') {
    return (
      <g clipPath={`url(#${clipId})`}>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={w} height={h} />
          </clipPath>
          <clipPath id={clipHazardId}>
            <rect x={0} y={hazardY} width={w} height={hazardH} />
          </clipPath>
        </defs>
        <NameWatermarkWall name={card.name} tint={card.tint} width={w} height={h} />
        <BiohazardMark cx={w / 2} cy={hazardY / 2} width={56} opacity={0.75} />
        <g clipPath={`url(#${clipHazardId})`}>
          <HazardStripe y={hazardY} height={hazardH} width={w} />
        </g>
        <image href={logoHref} x={w - 30} y={h - 17} width={24} height={13} preserveAspectRatio="xMidYMid meet" />
      </g>
    );
  }

  const notes =
    card.back.kind === 'skills'
      ? card.back.skillNotes ?? deriveCharacterSkillNotes(card.skills)
      : [];

  const bioLines =
    card.back.kind === 'bio'
      ? wrapSvgText({
          text: card.back.bioText || '',
          maxWidthMm: 45,
          fontSizeMm: 2.85,
          fontFamily: FONT_BODY,
          fontWeight: 400,
          maxLines: 18,
        })
      : [];

  const panelPoints = `41.5,0 ${w},0 ${w},${h} 30,${h}`;

  return (
    <g clipPath={`url(#${clipId})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={w} height={h} />
        </clipPath>
        <clipPath id={clipHazardId}>
          <rect x={0} y={hazardY} width={w} height={hazardH} />
        </clipPath>
        <clipPath id={clipPanelId}>
          <polygon points={panelPoints} />
        </clipPath>
      </defs>

      <NameWatermarkWall name={card.name} tint={card.tint} width={w} height={h} />

      {backPortraitSrc && (
        <PortraitImage
          imgRef={backPortraitRef}
          src={backPortraitSrc}
          centerX={19}
          centerY={44}
          baseHeightMm={70}
          mirrorDefault={!card.back.portrait}
        />
      )}

      <polygon points={panelPoints} fill="#f7f7f5" stroke="rgba(0,0,0,0.08)" strokeWidth={0.4} />
      <g clipPath={`url(#${clipPanelId})`}>
        <BiohazardMark cx={76} cy={42} width={60} />
      </g>

      {card.back.kind === 'skills' ? (
        (() => {
          const maxBottom = hazardY - 6;
          const totalChars = notes.reduce((s, n) => s + n.text.length + 28, 0);
          const bodySize = totalChars > 620 ? 2.1 : totalChars > 440 ? 2.38 : 2.65;
          const titleSize = bodySize + 0.5;
          const lineH = bodySize * 1.24;
          let curY = 12;

          return notes.map((note, idx) => {
            if (curY > maxBottom) return null;
            const leftEdgeAtY = 41.5 - (curY / h) * 11.5;
            const textX = Math.max(36.5, leftEdgeAtY + 3.8);
            const maxW = w - 6.5 - textX;
            const lines = wrapSvgText({
              text: note.text,
              maxWidthMm: maxW,
              fontSizeMm: bodySize,
              fontFamily: FONT_BODY,
              fontWeight: 400,
              maxLines: 9,
            });
            const blockStart = curY;
            curY += titleSize * 1.18 + lines.length * lineH + 2.8;
            return (
              <g key={idx}>
                <text
                  x={textX}
                  y={blockStart}
                  fill="#111111"
                  fontFamily={FONT_BODY}
                  fontWeight={900}
                  fontSize={titleSize}
                >
                  {note.title}:
                </text>
                {lines.map((line, li) => (
                  <text
                    key={li}
                    x={textX}
                    y={blockStart + titleSize * 1.18 + li * lineH}
                    fill="#222222"
                    fontFamily={FONT_BODY}
                    fontWeight={400}
                    fontSize={bodySize}
                  >
                    {line}
                  </text>
                ))}
              </g>
            );
          });
        })()
      ) : (
        <g>
          <text
            x={44}
            y={12}
            fill="#111111"
            fontFamily={FONT_COND}
            fontWeight={700}
            fontSize={5.2}
          >
            {(card.name || 'SURVIVOR').toUpperCase()}
          </text>
          <line x1={43.5} y1={14} x2={w - 6} y2={14} stroke={card.tint} strokeWidth={0.8} />
          {bioLines.map((line, li) => (
            <text
              key={li}
              x={42.5 - Math.min(4, li * 0.28)}
              y={19 + li * 3.5}
              fill="#222222"
              fontFamily={FONT_BODY}
              fontWeight={400}
              fontSize={2.85}
            >
              {line}
            </text>
          ))}
        </g>
      )}

      <g clipPath={`url(#${clipHazardId})`}>
        <HazardStripe y={hazardY} height={hazardH} width={w} />
      </g>

      <image
        href={logoHref}
        x={w - 37}
        y={h - 17.5}
        width={29}
        height={15.6}
        preserveAspectRatio="xMidYMid meet"
      />
    </g>
  );
}

export function CharacterCardFace({ card, side }: { card: CharacterCard; side: 'front' | 'back' }) {
  return side === 'front' ? <CharacterFront card={card} /> : <CharacterBack card={card} />;
}
