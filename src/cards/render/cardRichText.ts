import { TEXT_SYMBOLS, type SymbolDef } from '../../components/booklet/richText';
import { measureTextWidthMm } from './fitText';

export const BULLET_INDENT_MM = 2.4;

export type RichRun =
  | {
      kind: 'text';
      text: string;
      bold: boolean;
      italic: boolean;
      underline: boolean;
    }
  | {
      kind: 'symbol';
      def: SymbolDef;
    };

export interface RichLine {
  runs: RichRun[];
  widthMm: number;
  bullet: boolean;
}

export interface WrapRichTextOptions {
  text: string;
  maxWidthMm: number;
  fontSizeMm: number;
  fontFamily: string;
  baseWeight?: number;
  boldWeight?: number;
}

const SYMBOL_BY_TOKEN = new Map<string, SymbolDef>(TEXT_SYMBOLS.map((s) => [s.token, s]));

interface StyleState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/**
 * Parses inline markdown-style formatting (`***bold italic***`, `**bold**`,
 * `*italic*`, `__underline__`) and game symbol tokens (`[d1]`..`[d6]`, `[noise]`,
 * `[door]`, `[objective]`, `[objective-red]`, `[objective-blue]`, `[objective-green]`,
 * `[spawn]`, `[exit]`). Unknown `[...]` tokens stay literal.
 */
export function parseCardRichRuns(input: string): RichRun[] {
  const runs: RichRun[] = [];
  const pushText = (text: string, style: StyleState) => {
    if (!text) return;
    const prev = runs[runs.length - 1];
    if (
      prev &&
      prev.kind === 'text' &&
      prev.bold === style.bold &&
      prev.italic === style.italic &&
      prev.underline === style.underline
    ) {
      prev.text += text;
    } else {
      runs.push({ kind: 'text', text, ...style });
    }
  };

  function parseSegment(src: string, style: StyleState) {
    let i = 0;
    const n = src.length;
    while (i < n) {
      // Inline symbol `[token]`
      if (src[i] === '[') {
        const close = src.indexOf(']', i + 1);
        if (close > i + 1) {
          const token = src.slice(i + 1, close);
          const def = SYMBOL_BY_TOKEN.get(token);
          if (def) {
            runs.push({ kind: 'symbol', def });
            i = close + 1;
            continue;
          }
        }
      }

      // ***bold italic***
      if (src.startsWith('***', i)) {
        const close = src.indexOf('***', i + 3);
        if (close > i + 3) {
          parseSegment(src.slice(i + 3, close), { ...style, bold: true, italic: true });
          i = close + 3;
          continue;
        }
      }

      // **bold**
      if (src.startsWith('**', i)) {
        const close = src.indexOf('**', i + 2);
        if (close > i + 2) {
          parseSegment(src.slice(i + 2, close), { ...style, bold: true });
          i = close + 2;
          continue;
        }
      }

      // __underline__
      if (src.startsWith('__', i)) {
        const close = src.indexOf('__', i + 2);
        if (close > i + 2) {
          parseSegment(src.slice(i + 2, close), { ...style, underline: true });
          i = close + 2;
          continue;
        }
      }

      // *italic*
      if (src[i] === '*' && src[i + 1] !== '*') {
        const close = src.indexOf('*', i + 1);
        if (close > i + 1) {
          parseSegment(src.slice(i + 1, close), { ...style, italic: true });
          i = close + 1;
          continue;
        }
      }

      pushText(src[i], style);
      i += 1;
    }
  }

  parseSegment(input, { bold: false, italic: false, underline: false });
  return runs;
}

export function getSymbolWidthMm(def: SymbolDef, fontSizeMm: number): number {
  if (def.kind === 'die') return fontSizeMm * 1.05;
  const aspect = def.aspect ?? 1;
  return fontSizeMm * Math.min(1.45, Math.max(0.85, aspect * 1.05));
}

export function richLinePlainText(line: RichLine): string {
  return line.runs
    .map((r) => (r.kind === 'text' ? r.text : `[${r.def.token}]`))
    .join('');
}

type Atom =
  | {
      kind: 'space';
      text: string;
      style: StyleState;
      widthMm: number;
    }
  | {
      kind: 'word';
      text: string;
      style: StyleState;
      widthMm: number;
    }
  | {
      kind: 'symbol';
      def: SymbolDef;
      widthMm: number;
    };

function mergeRuns(atoms: Atom[]): RichRun[] {
  const runs: RichRun[] = [];
  for (const a of atoms) {
    if (a.kind === 'symbol') {
      runs.push({ kind: 'symbol', def: a.def });
    } else {
      const prev = runs[runs.length - 1];
      if (
        prev &&
        prev.kind === 'text' &&
        prev.bold === a.style.bold &&
        prev.italic === a.style.italic &&
        prev.underline === a.style.underline
      ) {
        prev.text += a.text;
      } else {
        runs.push({ kind: 'text', text: a.text, ...a.style });
      }
    }
  }
  return runs;
}

function finalizeLine(atoms: Atom[], bullet: boolean): RichLine {
  let end = atoms.length;
  while (end > 0 && atoms[end - 1].kind === 'space') {
    end -= 1;
  }
  const trimmed = atoms.slice(0, end);
  const widthMm = trimmed.reduce((sum, a) => sum + a.widthMm, 0);
  return {
    runs: mergeRuns(trimmed),
    widthMm: Math.round(widthMm * 100) / 100,
    bullet,
  };
}

/**
 * Wraps rich-formatted text (inline bold/italic/underline, bullet lines starting
 * with `- ` or `* `, and game symbol tokens) accurately within `maxWidthMm`.
 */
export function wrapRichSvgText(opts: WrapRichTextOptions): RichLine[] {
  const {
    text,
    maxWidthMm,
    fontSizeMm,
    fontFamily,
    baseWeight = 400,
    boldWeight = 700,
  } = opts;
  if (!text) return [];

  const measureText = (s: string, style: StyleState) =>
    measureTextWidthMm(
      s,
      fontSizeMm,
      fontFamily,
      style.bold ? boldWeight : baseWeight,
      style.italic ? 'italic' : 'normal',
      0,
    );

  const paragraphs = text.split(/\r?\n/);
  const lines: RichLine[] = [];

  for (const rawPara of paragraphs) {
    const bulletMatch = /^\s*[-*]\s+(.*)$/.exec(rawPara);
    const isBullet = Boolean(bulletMatch);
    const paraText = bulletMatch ? bulletMatch[1] : rawPara.trim();
    const effectiveMaxW = Math.max(4, maxWidthMm - (isBullet ? BULLET_INDENT_MM : 0));

    if (!paraText) {
      lines.push({ runs: [], widthMm: 0, bullet: isBullet });
      continue;
    }

    const rawRuns = parseCardRichRuns(paraText);
    const atoms: Atom[] = [];
    for (const run of rawRuns) {
      if (run.kind === 'symbol') {
        atoms.push({
          kind: 'symbol',
          def: run.def,
          widthMm: getSymbolWidthMm(run.def, fontSizeMm),
        });
      } else {
        const style: StyleState = {
          bold: run.bold,
          italic: run.italic,
          underline: run.underline,
        };
        const parts = run.text.split(/(\s+)/).filter(Boolean);
        for (const p of parts) {
          if (/^\s+$/.test(p)) {
            atoms.push({ kind: 'space', text: ' ', style, widthMm: measureText(' ', style) });
          } else {
            atoms.push({ kind: 'word', text: p, style, widthMm: measureText(p, style) });
          }
        }
      }
    }

    let current: Atom[] = [];
    let currentW = 0;

    const pushOversizedWord = (wordAtom: Extract<Atom, { kind: 'word' }>) => {
      const chars = Array.from(wordAtom.text);
      let chunk = '';
      let chunkW = 0;
      for (const ch of chars) {
        const next = chunk + ch;
        const nextW = measureText(next, wordAtom.style);
        if (chunk && nextW > effectiveMaxW) {
          lines.push(
            finalizeLine(
              [...current, { kind: 'word', text: chunk, style: wordAtom.style, widthMm: chunkW }],
              isBullet,
            ),
          );
          current = [];
          currentW = 0;
          chunk = ch;
          chunkW = measureText(ch, wordAtom.style);
        } else {
          chunk = next;
          chunkW = nextW;
        }
      }
      if (chunk) {
        current.push({ kind: 'word', text: chunk, style: wordAtom.style, widthMm: chunkW });
        currentW += chunkW;
      }
    };

    for (const atom of atoms) {
      if (atom.kind === 'space') {
        if (current.length === 0) continue;
        if (currentW + atom.widthMm <= effectiveMaxW) {
          current.push(atom);
          currentW += atom.widthMm;
        }
        continue;
      }

      if (currentW + atom.widthMm <= effectiveMaxW) {
        current.push(atom);
        currentW += atom.widthMm;
        continue;
      }

      if (current.length > 0) {
        lines.push(finalizeLine(current, isBullet));
        current = [];
        currentW = 0;
      }

      if (atom.kind === 'word' && atom.widthMm > effectiveMaxW) {
        pushOversizedWord(atom);
      } else {
        current.push(atom);
        currentW = atom.widthMm;
      }
    }

    if (current.length > 0) {
      lines.push(finalizeLine(current, isBullet));
    }
  }

  return lines;
}
