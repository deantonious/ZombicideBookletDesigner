import { describe, expect, it } from 'vitest';
import {
  BULLET_INDENT_MM,
  parseCardRichRuns,
  richLinePlainText,
  wrapRichSvgText,
} from './cardRichText';

describe('parseCardRichRuns', () => {
  it('parses bold, italic, bold-italic, underline, and game symbols', () => {
    const runs = parseCardRichRuns(
      'Roll [d6] for **damage**, *stealth*, ***crit***, and __stay__ [unknown].',
    );
    expect(runs).toEqual([
      { kind: 'text', text: 'Roll ', bold: false, italic: false, underline: false },
      { kind: 'symbol', def: expect.objectContaining({ token: 'd6', kind: 'die' }) },
      { kind: 'text', text: ' for ', bold: false, italic: false, underline: false },
      { kind: 'text', text: 'damage', bold: true, italic: false, underline: false },
      { kind: 'text', text: ', ', bold: false, italic: false, underline: false },
      { kind: 'text', text: 'stealth', bold: false, italic: true, underline: false },
      { kind: 'text', text: ', ', bold: false, italic: false, underline: false },
      { kind: 'text', text: 'crit', bold: true, italic: true, underline: false },
      { kind: 'text', text: ', and ', bold: false, italic: false, underline: false },
      { kind: 'text', text: 'stay', bold: false, italic: false, underline: true },
      { kind: 'text', text: ' [unknown].', bold: false, italic: false, underline: false },
    ]);
  });
});

describe('wrapRichSvgText', () => {
  it('detects bullet lines and reserves hanging indent', () => {
    const lines = wrapRichSvgText({
      text: '- First **rule** item [noise]\n* Second *italic* item',
      maxWidthMm: 50,
      fontSizeMm: 3,
      fontFamily: 'CardCondensed, sans-serif',
      baseWeight: 400,
      boldWeight: 700,
    });
    expect(lines).toHaveLength(2);
    expect(lines[0].bullet).toBe(true);
    expect(lines[1].bullet).toBe(true);
    expect(lines[0].widthMm).toBeLessThanOrEqual(50 - BULLET_INDENT_MM);
    expect(richLinePlainText(lines[0])).toBe('First rule item [noise]');
    expect(richLinePlainText(lines[1])).toBe('Second italic item');
  });

  it('breaks oversized unbroken words inside bold formatting cleanly', () => {
    const word = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const lines = wrapRichSvgText({
      text: `**${word}**`,
      maxWidthMm: 18,
      fontSizeMm: 3,
      fontFamily: 'CardCondensed, sans-serif',
      baseWeight: 400,
      boldWeight: 700,
    });
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map(richLinePlainText).join('')).toBe(word);
    for (const line of lines) {
      expect(line.widthMm).toBeLessThanOrEqual(18);
      for (const r of line.runs) {
        if (r.kind === 'text') expect(r.bold).toBe(true);
      }
    }
  });
});
