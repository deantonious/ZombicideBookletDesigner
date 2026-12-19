import { describe, expect, it } from 'vitest';
import { parseBlockText } from './blockText';

describe('parseBlockText', () => {
  it('returns empty array for empty string', () => {
    expect(parseBlockText('')).toEqual([]);
  });

  it('splits paragraphs on blank lines and preserves single newlines within a paragraph', () => {
    const blocks = parseBlockText('Line one\nLine two\n\nSecond paragraph');
    expect(blocks).toEqual([
      {
        kind: 'paragraph',
        lines: [
          [{ kind: 'text', text: 'Line one' }],
          [{ kind: 'text', text: 'Line two' }],
        ],
      },
      {
        kind: 'paragraph',
        lines: [[{ kind: 'text', text: 'Second paragraph' }]],
      },
    ]);
  });

  it('parses bullet lists starting with "- "', () => {
    const blocks = parseBlockText('Intro:\n- First item\n- Second item\n\nAfter');
    expect(blocks).toEqual([
      { kind: 'paragraph', lines: [[{ kind: 'text', text: 'Intro:' }]] },
      {
        kind: 'list',
        items: [
          [{ kind: 'text', text: 'First item' }],
          [{ kind: 'text', text: 'Second item' }],
        ],
      },
      { kind: 'paragraph', lines: [[{ kind: 'text', text: 'After' }]] },
    ]);
  });

  it('parses inline **bold**, *italic*, nested markers, and preserves symbol tokens', () => {
    const blocks = parseBlockText('Roll [d6] for **bold** and *italic* with ***both*** and [noise].');
    expect(blocks).toEqual([
      {
        kind: 'paragraph',
        lines: [
          [
            { kind: 'text', text: 'Roll [d6] for ' },
            { kind: 'bold', children: [{ kind: 'text', text: 'bold' }] },
            { kind: 'text', text: ' and ' },
            { kind: 'italic', children: [{ kind: 'text', text: 'italic' }] },
            { kind: 'text', text: ' with ' },
            { kind: 'bold', children: [{ kind: 'italic', children: [{ kind: 'text', text: 'both' }] }] },
            { kind: 'text', text: ' and [noise].' },
          ],
        ],
      },
    ]);
  });

  it('leaves unclosed markers as literal text', () => {
    const blocks = parseBlockText('Keep **unclosed and *single literal');
    expect(blocks).toEqual([
      {
        kind: 'paragraph',
        lines: [[{ kind: 'text', text: 'Keep **unclosed and *single literal' }]],
      },
    ]);
  });

  it('handles CRLF line endings', () => {
    const blocks = parseBlockText('One\r\n\r\n- Item A\r\n- Item B');
    expect(blocks).toHaveLength(2);
    expect(blocks[0].kind).toBe('paragraph');
    expect(blocks[1].kind).toBe('list');
  });
});
