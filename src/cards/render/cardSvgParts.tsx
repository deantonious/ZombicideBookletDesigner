import type { PointerEvent as ReactPointerEvent } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import { BLOOD_STAIN_PATHS } from '../../data/cards/bloodStainPaths.generated';
import type { CardBloodStain } from '../../data/cards/types';
import { BULLET_INDENT_MM, getSymbolWidthMm, type RichLine } from './cardRichText';
import { fitText, measureTextWidthMm } from './fitText';

const DIE_PIP_GRID: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export interface CardStainEditorProps {
  selectedStainId: string | null;
  onSelectStain: (id: string | null) => void;
  onStartDragStain: (
    e: ReactPointerEvent<SVGElement>,
    stainId: string,
    mode: 'move' | 'resize' | 'rotate',
  ) => void;
}

export function RichSvgLine({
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

export function BloodStainPath({ stain, fill }: { stain: CardBloodStain; fill: string }) {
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

/** Interactive blood stain hit targets & selection handles (stripped on export via data-card-guide). */
export function CardStainHandles({
  stains,
  stainEditor,
}: {
  stains: CardBloodStain[];
  stainEditor: CardStainEditorProps;
}) {
  if (stains.length === 0) return null;
  return (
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
  );
}

const FONT_COND = 'CardCondensed, Interstate, Arial, sans-serif';

/** Format card number badge text (zero-padded to 2 digits, e.g. 9 → "#09"). */
export function formatObjectiveBadgeNumber(n: number): string {
  const num = Math.max(0, Math.round(n));
  return `#${String(num).padStart(2, '0')}`;
}

/** Yellow badge rect (#fecc00) that sizes itself to fit short labels like "#09" or "09R". */
export function CardBadge({
  text,
  anchorX,
  anchorY,
  alignX,
  alignY,
  heightMm = 5.4,
  minWidthMm = 8.4,
  maxWidthMm = 18.0,
  padXMm = 1.6,
  fontSizeMm = 3.2,
  minFontSizeMm = 1.9,
}: {
  text: string;
  anchorX: number;
  anchorY: number;
  alignX: 'left' | 'right';
  alignY: 'top' | 'bottom';
  heightMm?: number;
  minWidthMm?: number;
  maxWidthMm?: number;
  padXMm?: number;
  fontSizeMm?: number;
  minFontSizeMm?: number;
}) {
  const fit = fitText({
    text,
    maxWidthMm: Math.max(1, maxWidthMm - 2 * padXMm),
    fontSizeMm,
    minFontSizeMm,
    fontFamily: FONT_COND,
    fontWeight: 700,
    letterSpacingEm: 0.01,
  });
  const widthMm = Math.max(minWidthMm, Math.min(maxWidthMm, fit.measuredWidthMm + 2 * padXMm));
  const x = alignX === 'left' ? anchorX : anchorX - widthMm;
  const y = alignY === 'top' ? anchorY : anchorY - heightMm;
  return (
    <g>
      <rect x={x} y={y} width={widthMm} height={heightMm} fill="#f4c900" />
      <text
        x={x + widthMm / 2}
        y={y + heightMm * 0.54}
        textAnchor="middle"
        dominantBaseline="central"
        fill="#111111"
        fontFamily={FONT_COND}
        fontWeight={700}
        fontSize={fit.fontSizeMm}
        letterSpacing={`${fit.letterSpacingEm}em`}
      >
        {text}
      </text>
    </g>
  );
}

export interface TagLabelMetrics {
  widthMm: number;
  heightMm: number;
  fontSizeMm: number;
  letterSpacingEm: number;
}

/** Pure sizing helper for auto-resizing paper labels on the Objective card back. */
export function computeTagLabelMetrics(opts: {
  text: string;
  fontFamily: string;
  fontWeight: number;
  fontSizeMm: number;
  minFontSizeMm: number;
  padXMm: number;
  heightMm: number;
  minWidthMm: number;
  maxWidthMm: number;
  letterSpacingEm?: number;
}): TagLabelMetrics {
  const maxTextW = Math.max(1, opts.maxWidthMm - 2 * opts.padXMm);
  const fit = fitText({
    text: opts.text,
    maxWidthMm: maxTextW,
    fontSizeMm: opts.fontSizeMm,
    minFontSizeMm: opts.minFontSizeMm,
    fontFamily: opts.fontFamily,
    fontWeight: opts.fontWeight,
    letterSpacingEm: opts.letterSpacingEm ?? 0,
  });
  const widthMm = Math.max(
    opts.minWidthMm,
    Math.min(opts.maxWidthMm, fit.measuredWidthMm + 2 * opts.padXMm),
  );
  return {
    widthMm: Math.round(widthMm * 100) / 100,
    heightMm: opts.heightMm,
    fontSizeMm: fit.fontSizeMm,
    letterSpacingEm: fit.letterSpacingEm,
  };
}

/** Deterministic slightly torn polygon points centered at (0, 0). */
function tornRectPoints(w: number, h: number, seed: number): string {
  const hw = w / 2;
  const hh = h / 2;
  const rand = (i: number) => {
    const x = Math.sin((seed + 1) * 12.9898 + i * 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  };
  const pts: string[] = [];
  const topSteps = Math.max(4, Math.round(w / 4));
  for (let i = 0; i <= topSteps; i++) {
    const x = -hw + (w * i) / topSteps;
    const y = -hh + rand(i) * 0.22;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  const sideSteps = 3;
  for (let i = 1; i < sideSteps; i++) {
    const y = -hh + (h * i) / sideSteps;
    const x = hw + rand(100 + i) * 0.26;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  for (let i = topSteps; i >= 0; i--) {
    const x = -hw + (w * i) / topSteps;
    const y = hh + rand(200 + i) * 0.22;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  for (let i = sideSteps - 1; i >= 1; i--) {
    const y = -hh + (h * i) / sideSteps;
    const x = -hw + rand(300 + i) * 0.26;
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }
  return pts.join(' ');
}

/** Auto-sizing paper tag label with deterministic torn edges and drop shadow. */
export function CardTagLabel({
  text,
  centerX,
  centerY,
  fill,
  textFill,
  fontFamily,
  fontWeight,
  fontSizeMm,
  minFontSizeMm,
  padXMm,
  heightMm,
  minWidthMm,
  maxWidthMm,
  rotateDeg = 0,
  underline = false,
  letterSpacingEm = 0,
  seed = 1,
}: {
  text: string;
  centerX: number;
  centerY: number;
  fill: string;
  textFill: string;
  fontFamily: string;
  fontWeight: number;
  fontSizeMm: number;
  minFontSizeMm: number;
  padXMm: number;
  heightMm: number;
  minWidthMm: number;
  maxWidthMm: number;
  rotateDeg?: number;
  underline?: boolean;
  letterSpacingEm?: number;
  seed?: number;
}) {
  const m = computeTagLabelMetrics({
    text,
    fontFamily,
    fontWeight,
    fontSizeMm,
    minFontSizeMm,
    padXMm,
    heightMm,
    minWidthMm,
    maxWidthMm,
    letterSpacingEm,
  });
  const pts = tornRectPoints(m.widthMm, m.heightMm, seed);
  return (
    <g transform={`translate(${centerX} ${centerY}) rotate(${rotateDeg})`}>
      <polygon points={pts} fill="rgba(0,0,0,0.38)" transform="translate(-0.45 0.55)" />
      <polygon points={pts} fill={fill} stroke="rgba(0,0,0,0.12)" strokeWidth={0.14} />
      {underline && (
        <line
          x1={-m.widthMm / 2 + 1.5}
          x2={m.widthMm / 2 - 1.5}
          y1={m.heightMm / 2 - 0.85}
          y2={m.heightMm / 2 - 0.85}
          stroke="#7b8287"
          strokeWidth={0.35}
        />
      )}
      <text
        x={0}
        y={underline ? -0.35 : 0.15}
        textAnchor="middle"
        dominantBaseline="central"
        fill={textFill}
        fontFamily={fontFamily}
        fontWeight={fontWeight}
        fontSize={m.fontSizeMm}
        letterSpacing={`${m.letterSpacingEm}em`}
      >
        {text}
      </text>
    </g>
  );
}
