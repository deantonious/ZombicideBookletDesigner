import { useId } from 'react';
import { assetUrl } from '../../data/assetManifest';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import type { NoteCard } from '../../data/cards/types';
import { useCardImageSrc } from '../../store/cardImageStore';
import {
  BloodStainPath,
  CardStainHandles,
  RichSvgLine,
  type CardStainEditorProps,
} from './cardSvgParts';
import { getCardStrings } from './cardStrings';
import { fitText } from './fitText';
import { layoutStoryEffectFront, NOTE_LAYOUT } from './objectiveLayout';
import { wrapSvgText } from './wrapText';

const TPL = CARD_TEMPLATES.objective;
const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';
const FONT_NOTE = 'CardNoteDisplay, CardCondensed, Interstate, Arial, sans-serif';
const FONT_HAND = 'GorriSans, Overpass, Arial, sans-serif';
const FONT_BODY = 'Interstate, Overpass, Arial, sans-serif';

const NOTE_BG_IMG = 'images/cards/objective/back-note-clean.png';
const NOTE_SLANT_DEG = -4.45;
/** Cap height of ZombicideNote.ttf per em (build-note-font.py). */
const NOTE_CAP_EM = 0.72;
/** Same size for both lines so letters and digits share a ~19.4 mm cap height. */
const NOTE_SIZE_MM = 27;

export function NoteCardFace({
  card,
  side,
  stainEditor,
}: {
  card: NoteCard;
  side: 'front' | 'back';
  stainEditor?: CardStainEditorProps;
}) {
  const uid = useId().replace(/:/g, '');
  const clipId = `note-clip-${uid}`;
  const w = TPL.fullWidthMm;
  const h = TPL.fullHeightMm;
  const strings = getCardStrings(card.lang);
  const frontBgSrc = useCardImageSrc(card.frontBg?.imageId);

  if (side === 'back') {
    const noteTextLines = wrapSvgText({
      text: card.back.text ?? '',
      maxWidthMm: 49,
      fontSizeMm: 2.4,
      fontFamily: FONT_BODY,
      fontWeight: 400,
      maxLines: 2,
    });
    const tagText = card.tag?.trim().toUpperCase() ?? '';
    const tagFit = tagText
      ? fitText({
          text: tagText,
          maxWidthMm: 52.0,
          fontSizeMm: 3.6,
          minFontSizeMm: 2.0,
          fontFamily: FONT_COND,
          fontWeight: 700,
        })
      : null;
    const tagBoxW = tagFit ? Math.max(12.0, Math.min(56.0, tagFit.measuredWidthMm + 5.0)) : 0;
    const tagBoxH = 5.9;
    const tagBoxX = (w - tagBoxW) / 2;
    const tagBoxY = 7.4;

    const noteTitleFit = fitText({
      text: strings.noteTag,
      maxWidthMm: 53.5,
      fontSizeMm: NOTE_SIZE_MM,
      minFontSizeMm: 12,
      fontFamily: FONT_NOTE,
      fontWeight: 400,
    });
    const noteNumText = `#${card.number}`;
    const noteNumFit = fitText({
      text: noteNumText,
      maxWidthMm: 48.0,
      fontSizeMm: NOTE_SIZE_MM,
      minFontSizeMm: 12,
      fontFamily: FONT_NOTE,
      fontWeight: 400,
    });

    return (
      <g clipPath={`url(#${clipId})`}>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={w} height={h} />
          </clipPath>
        </defs>
        <image href={assetUrl(NOTE_BG_IMG)} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />

        {tagText && tagFit && (
          <g>
            <rect x={tagBoxX - 0.55} y={tagBoxY + 0.55} width={tagBoxW} height={tagBoxH} fill="rgba(0,0,0,0.45)" />
            <rect
              x={tagBoxX}
              y={tagBoxY}
              width={tagBoxW}
              height={tagBoxH}
              fill="#f1efe5"
              stroke="rgba(0,0,0,0.12)"
              strokeWidth={0.15}
            />
            <line
              x1={tagBoxX + 1.8}
              x2={tagBoxX + tagBoxW - 1.8}
              y1={tagBoxY + tagBoxH - 0.95}
              y2={tagBoxY + tagBoxH - 0.95}
              stroke="#7b8287"
              strokeWidth={0.42}
            />
            <text
              x={w / 2}
              y={tagBoxY + (tagBoxH - 0.95) * 0.52}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#58616a"
              fontFamily={FONT_COND}
              fontWeight={700}
              fontSize={tagFit.fontSizeMm}
              letterSpacing={`${tagFit.letterSpacingEm}em`}
            >
              {tagText}
            </text>
          </g>
        )}

        <g transform={`translate(34.5 33.3) rotate(${NOTE_SLANT_DEG})`}>
          <text
            x={0}
            y={(noteTitleFit.fontSizeMm * NOTE_CAP_EM) / 2}
            textAnchor="middle"
            fill="#eff2f5"
            fontFamily={FONT_NOTE}
            fontWeight={400}
            fontSize={noteTitleFit.fontSizeMm}
            letterSpacing={`${noteTitleFit.letterSpacingEm}em`}
          >
            {strings.noteTag}
          </text>
        </g>

        <g transform={`translate(34.5 60) rotate(${NOTE_SLANT_DEG})`}>
          <text
            x={0}
            y={(noteNumFit.fontSizeMm * NOTE_CAP_EM) / 2}
            textAnchor="middle"
            fill="#eff2f5"
            fontFamily={FONT_NOTE}
            fontWeight={400}
            fontSize={noteNumFit.fontSizeMm}
            letterSpacing={`${noteNumFit.letterSpacingEm}em`}
          >
            {noteNumText}
          </text>
        </g>

        {noteTextLines.length > 0 && (
          <g>
            {noteTextLines.map((line, i) => (
              <text
                key={i}
                x={w / 2}
                y={78.5 + i * 2.9}
                textAnchor="middle"
                fill="#f4f4f2"
                fontFamily={FONT_BODY}
                fontSize={2.4}
              >
                {line}
              </text>
            ))}
          </g>
        )}
      </g>
    );
  }

  // FRONT: auto-expanding white story & gray effect boxes wrapped to full box width
  const layout = layoutStoryEffectFront(card.story ?? '', card.effect ?? '', NOTE_LAYOUT);
  const C = NOTE_LAYOUT;
  const stains = card.bloodStains ?? [];
  const behindStains = stains.filter((s) => s.behindBoxes);
  const overStains = stains.filter((s) => !s.behindBoxes);
  const bgRef = card.frontBg;
  const bgScale = bgRef?.scale || 1;
  const bgSx = (bgRef?.flipX ? -1 : 1) * bgScale;

  return (
    <g clipPath={`url(#${clipId})`}>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={w} height={h} />
        </clipPath>
      </defs>

      {/* 1. Background: custom image if set, otherwise default yellow/black warning stripes */}
      {frontBgSrc && bgRef?.imageId ? (
        <g>
          <rect x={0} y={0} width={w} height={h} fill="#141414" />
          <g
            transform={`translate(${w / 2 + bgRef.x} ${h / 2 + bgRef.y}) rotate(${bgRef.rotate || 0}) scale(${bgSx} ${bgScale})`}
          >
            <image
              href={frontBgSrc}
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              preserveAspectRatio="xMidYMid slice"
            />
          </g>
        </g>
      ) : (
        <image href={assetUrl(TPL.images['front-bg'])} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />
      )}

      {/* 2. Blood stains behind the paper text boxes */}
      {behindStains.map((stain) => (
        <BloodStainPath key={stain.id} stain={stain} fill="#b51c17" />
      ))}

      {/* 3. Auto-expanding gray effect box (anchored bottom at effectBottomY, hidden when empty) */}
      {layout.effectBottomY !== null && (
        <image
          href={assetUrl(TPL.images['front-effect-box'])}
          x={0}
          y={layout.effectBottomY - h}
          width={w}
          height={h}
          preserveAspectRatio="none"
        />
      )}

      {/* 4. Auto-expanding white story box (torn slanted bottom anchored at storyBottomY) */}
      <image
        href={assetUrl(TPL.images['front-story-box'])}
        x={0}
        y={layout.storyBottomY - h}
        width={w}
        height={h}
        preserveAspectRatio="none"
      />

      {/* 5. Blood stains over the torn paper edges (normal blend, kept below text) */}
      {overStains.map((stain) => (
        <BloodStainPath key={stain.id} stain={stain} fill="#c21f1a" />
      ))}

      {/* 6. Handwritten Story text (centered unless bulleted, with rich formatting & symbols) */}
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

      {/* 7. Effect text inside gray box (full gray box width, rich formatting & symbols) */}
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

      {/* 8. Interactive blood stain handles */}
      {stainEditor && <CardStainHandles stains={stains} stainEditor={stainEditor} />}
    </g>
  );
}
