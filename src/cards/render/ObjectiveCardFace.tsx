import { useId, type PointerEvent as ReactPointerEvent } from 'react';
import { assetUrl, tokenImageUrl } from '../../data/assetManifest';
import { BLOOD_STAIN_PATHS } from '../../data/cards/bloodStainPaths.generated';
import { CARD_TEMPLATES } from '../../data/cards/cardTemplates.generated';
import type { CardBloodStain, ObjectiveCard } from '../../data/cards/types';
import { useCardImageSrc } from '../../store/cardImageStore';
import { BULLET_INDENT_MM, getSymbolWidthMm, type RichLine } from './cardRichText';
import { getCardStrings } from './cardStrings';
import { fitText, measureTextWidthMm } from './fitText';
import { layoutObjectiveFront, OBJECTIVE_LAYOUT_CONSTANTS } from './objectiveLayout';
import { wrapSvgText } from './wrapText';

const DIE_PIP_GRID: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function RichSvgLine({
  line,
  startX,
  baselineY,
  fontSizeMm,
  fontFamily,
  fill,
  baseWeight,
  boldWeight,
}: {
  line: RichLine;
  startX: number;
  baselineY: number;
  fontSizeMm: number;
  fontFamily: string;
  fill: string;
  baseWeight: number;
  boldWeight: number;
}) {
  let curX = startX + (line.bullet ? BULLET_INDENT_MM : 0);
  const symH = fontSizeMm * 1.02;
  const symY = baselineY - fontSizeMm * 0.82;

  return (
    <g>
      {line.bullet && (
        <circle cx={startX + 0.9} cy={baselineY - fontSizeMm * 0.34} r={fontSizeMm * 0.16} fill={fill} />
      )}
      {line.runs.map((run, idx) => {
        if (run.kind === 'symbol') {
          const symW = getSymbolWidthMm(run.def, fontSizeMm);
          const x = curX;
          curX += symW;
          if (run.def.kind === 'die') {
            const pips = DIE_PIP_GRID[run.def.pips ?? 1] ?? [];
            const side = fontSizeMm * 0.95;
            const dy = baselineY - side * 0.86;
            const dx = x + (symW - side) / 2;
            const scale = side / 24;
            return (
              <g key={idx} transform={`translate(${dx} ${dy}) scale(${scale})`}>
                <rect x={0.5} y={0.5} width={23} height={23} rx={5} fill="#111111" />
                {pips.map((p) => (
                  <circle
                    key={p}
                    cx={6 + (p % 3) * 6}
                    cy={6 + Math.floor(p / 3) * 6}
                    r={2.15}
                    fill="#ffffff"
                  />
                ))}
              </g>
            );
          }
          return (
            <image
              key={idx}
              href={tokenImageUrl(run.def.tokenName ?? '')}
              x={x}
              y={symY}
              width={symW}
              height={symH}
              preserveAspectRatio="xMidYMid meet"
            />
          );
        }

        const weight = run.bold ? boldWeight : baseWeight;
        const style = run.italic ? 'italic' : 'normal';
        const runW = measureTextWidthMm(run.text, fontSizeMm, fontFamily, weight, style, 0);
        const x = curX;
        curX += runW;
        return (
          <text
            key={idx}
            x={x}
            y={baselineY}
            fill={fill}
            fontFamily={fontFamily}
            fontWeight={weight}
            fontStyle={style}
            fontSize={fontSizeMm}
            textDecoration={run.underline ? 'underline' : undefined}
            xmlSpace="preserve"
          >
            {run.text}
          </text>
        );
      })}
    </g>
  );
}

export interface ObjectiveStainEditorProps {
  selectedStainId: string | null;
  onSelectStain: (id: string | null) => void;
  onStartDragStain: (
    e: ReactPointerEvent<SVGElement>,
    stainId: string,
    mode: 'move' | 'resize' | 'rotate',
  ) => void;
}

const TPL = CARD_TEMPLATES.objective;
const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';
const FONT_NOTE = 'CardNoteDisplay, CardCondensed, Interstate, Arial, sans-serif';
const FONT_HAND = 'GorriSans, Overpass, Arial, sans-serif';
const FONT_BODY = 'Interstate, Overpass, Arial, sans-serif';

const NOTE_BG_IMG = 'images/cards/objective/back-note-clean.png';
const NOTE_SLANT_DEG = -4.45;

function BloodStainPath({ stain, fill }: { stain: CardBloodStain; fill: string }) {
  const d = BLOOD_STAIN_PATHS[stain.glyph] ?? BLOOD_STAIN_PATHS.X;
  const opacity = typeof stain.opacity === 'number' && Number.isFinite(stain.opacity) ? stain.opacity : 0.85;
  return (
    <path
      d={d}
      fill={fill}
      fillRule="evenodd"
      opacity={opacity}
      transform={`translate(${stain.x} ${stain.y}) rotate(${stain.rotation}) scale(${stain.size})`}
    />
  );
}

export function ObjectiveCardFace({
  card,
  side,
  stainEditor,
}: {
  card: ObjectiveCard;
  side: 'front' | 'back';
  stainEditor?: ObjectiveStainEditorProps;
}) {
  const uid = useId().replace(/:/g, '');
  const clipId = `obj-clip-${uid}`;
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
      fontSizeMm: 38.0,
      minFontSizeMm: 14,
      fontFamily: FONT_NOTE,
      fontWeight: 400,
      letterSpacingEm: 0.01,
    });
    const noteNumText = `#${card.number}`;
    const noteNumFit = fitText({
      text: noteNumText,
      maxWidthMm: 48.0,
      fontSizeMm: 38.5,
      minFontSizeMm: 14,
      fontFamily: FONT_NOTE,
      fontWeight: 400,
      letterSpacingEm: 0.01,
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

        <g transform={`translate(34.5 34.5) rotate(${NOTE_SLANT_DEG})`}>
          <text
            x={0}
            y={0}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#eff2f5"
            fontFamily={FONT_NOTE}
            fontWeight={400}
            fontSize={noteTitleFit.fontSizeMm}
            letterSpacing={`${noteTitleFit.letterSpacingEm}em`}
          >
            {strings.noteTag}
          </text>
        </g>

        <g transform={`translate(34.5 62.5) rotate(${NOTE_SLANT_DEG})`}>
          <text
            x={0}
            y={0}
            textAnchor="middle"
            dominantBaseline="central"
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
  const layout = layoutObjectiveFront(card.story ?? '', card.effect ?? '');
  const C = OBJECTIVE_LAYOUT_CONSTANTS;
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

      {/* 8. Interactive blood stain hit targets & selection handles (stripped on export via data-card-guide) */}
      {stainEditor && stains.length > 0 && (
        <g data-card-guide="stain-handles">
          {stains.map((stain) => {
            const isSelected = stain.id === stainEditor.selectedStainId;
            const half = stain.size / 2;
            return (
              <g key={stain.id} transform={`translate(${stain.x} ${stain.y}) rotate(${stain.rotation})`}>
                <rect
                  x={-half}
                  y={-half}
                  width={stain.size}
                  height={stain.size}
                  fill="transparent"
                  stroke={isSelected ? '#2ebcee' : 'none'}
                  strokeWidth={0.55}
                  strokeDasharray={isSelected ? '1.8 1.2' : undefined}
                  style={{ cursor: 'move' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    stainEditor.onSelectStain(stain.id);
                    stainEditor.onStartDragStain(e, stain.id, 'move');
                  }}
                />
                {isSelected && (
                  <>
                    {/* High-contrast inner dash overlay */}
                    <rect
                      x={-half}
                      y={-half}
                      width={stain.size}
                      height={stain.size}
                      fill="none"
                      stroke="#fecc00"
                      strokeWidth={0.35}
                      strokeDasharray="1.8 1.2"
                      strokeDashoffset={1.5}
                      pointerEvents="none"
                    />
                    {/* Rotate stalk + knob above top edge */}
                    <line
                      x1={0}
                      y1={-half}
                      x2={0}
                      y2={-half - 4.4}
                      stroke="#2ebcee"
                      strokeWidth={0.5}
                      pointerEvents="none"
                    />
                    <circle
                      cx={0}
                      cy={-half - 4.8}
                      r={1.9}
                      fill="#fecc00"
                      stroke="#111111"
                      strokeWidth={0.45}
                      style={{ cursor: 'grab' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        stainEditor.onStartDragStain(e, stain.id, 'rotate');
                      }}
                    />
                    {/* Bottom-right resize knob */}
                    <rect
                      x={half - 1.7}
                      y={half - 1.7}
                      width={3.4}
                      height={3.4}
                      rx={0.4}
                      fill="#2ebcee"
                      stroke="#111111"
                      strokeWidth={0.45}
                      style={{ cursor: 'nwse-resize' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        stainEditor.onStartDragStain(e, stain.id, 'resize');
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}
