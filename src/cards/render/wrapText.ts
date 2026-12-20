import { measureTextWidthMm } from './fitText';

export interface WrapTextOptions {
  text: string;
  maxWidthMm: number;
  fontSizeMm: number;
  fontFamily: string;
  fontWeight?: number | string;
  fontStyle?: string;
  maxLines?: number;
}

/**
 * Splits a single word that exceeds `maxWidthMm` across character boundaries,
 * always consuming at least one character per chunk.
 */
function breakWordToWidth(word: string, maxWidthMm: number, measure: (s: string) => number): string[] {
  const chars = Array.from(word);
  if (chars.length <= 1) return [word];
  const parts: string[] = [];
  let chunk = chars[0];
  for (let i = 1; i < chars.length; i++) {
    const next = chunk + chars[i];
    if (measure(next) <= maxWidthMm) {
      chunk = next;
    } else {
      parts.push(chunk);
      chunk = chars[i];
    }
  }
  parts.push(chunk);
  return parts;
}

/** Wraps text into lines that fit within `maxWidthMm`, respecting explicit newlines and breaking oversized words. */
export function wrapSvgText(opts: WrapTextOptions): string[] {
  const { text, maxWidthMm, fontSizeMm, fontFamily, fontWeight = 400, fontStyle = 'normal', maxLines } = opts;
  if (!text) return [];

  const measure = (s: string) => measureTextWidthMm(s, fontSizeMm, fontFamily, fontWeight, fontStyle, 0);
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      if (maxLines && lines.length >= maxLines) return lines.slice(0, maxLines);
      continue;
    }

    let current = '';
    for (const word of words) {
      if (!current) {
        if (measure(word) <= maxWidthMm) {
          current = word;
        } else {
          const chunks = breakWordToWidth(word, maxWidthMm, measure);
          for (let c = 0; c < chunks.length - 1; c++) {
            lines.push(chunks[c]);
            if (maxLines && lines.length >= maxLines) return lines.slice(0, maxLines);
          }
          current = chunks[chunks.length - 1];
        }
        continue;
      }

      const candidate = `${current} ${word}`;
      if (measure(candidate) <= maxWidthMm) {
        current = candidate;
      } else {
        lines.push(current);
        if (maxLines && lines.length >= maxLines) return lines.slice(0, maxLines);
        if (measure(word) <= maxWidthMm) {
          current = word;
        } else {
          const chunks = breakWordToWidth(word, maxWidthMm, measure);
          for (let c = 0; c < chunks.length - 1; c++) {
            lines.push(chunks[c]);
            if (maxLines && lines.length >= maxLines) return lines.slice(0, maxLines);
          }
          current = chunks[chunks.length - 1];
        }
      }
    }

    if (current) {
      lines.push(current);
      if (maxLines && lines.length >= maxLines) return lines.slice(0, maxLines);
    }
  }

  return maxLines ? lines.slice(0, maxLines) : lines;
}
