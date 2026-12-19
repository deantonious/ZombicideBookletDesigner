import { Fragment } from 'react';
import { RichText } from './richText';

export type InlineSpan =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; children: InlineSpan[] }
  | { kind: 'italic'; children: InlineSpan[] };

export type TextBlock =
  | { kind: 'paragraph'; lines: InlineSpan[][] }
  | { kind: 'list'; items: InlineSpan[][] };

/**
 * Parses inline `**bold**` and `*italic*` markers while keeping `[symbol]`
 * tokens untouched so `<RichText>` renders them at leaf text nodes.
 * Unclosed markers remain literal text.
 */
function parseInline(src: string): InlineSpan[] {
  const out: InlineSpan[] = [];
  let buf = '';
  let i = 0;

  const flush = () => {
    if (buf) {
      out.push({ kind: 'text', text: buf });
      buf = '';
    }
  };

  while (i < src.length) {
    if (src.startsWith('***', i)) {
      const end = src.indexOf('***', i + 3);
      if (end > i + 3) {
        flush();
        out.push({ kind: 'bold', children: [{ kind: 'italic', children: parseInline(src.slice(i + 3, end)) }] });
        i = end + 3;
        continue;
      }
      buf += '***';
      i += 3;
      continue;
    }
    if (src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: 'bold', children: parseInline(src.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
      buf += '**';
      i += 2;
      continue;
    }
    if (src[i] === '*') {
      const end = src.indexOf('*', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ kind: 'italic', children: parseInline(src.slice(i + 1, end)) });
        i = end + 1;
        continue;
      }
    }
    buf += src[i];
    i++;
  }
  flush();
  return out;
}

/**
 * Pure markdown-lite block parser for info box content:
 * - Blank lines split paragraphs.
 * - Consecutive lines starting with `- ` form a `<ul>`.
 * - Inline `**bold**` and `*italic*` are supported.
 * - Inline symbol tokens (`[d1]`, `[noise]`, …) stay intact for `<RichText>`.
 */
export function parseBlockText(src: string): TextBlock[] {
  if (!src) return [];
  const rawLines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: TextBlock[] = [];
  let paraLines: InlineSpan[][] = [];
  let listItems: InlineSpan[][] = [];

  const flushPara = () => {
    if (paraLines.length > 0) {
      blocks.push({ kind: 'paragraph', lines: paraLines });
      paraLines = [];
    }
  };
  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ kind: 'list', items: listItems });
      listItems = [];
    }
  };

  for (const line of rawLines) {
    if (line.trim() === '') {
      flushPara();
      flushList();
      continue;
    }
    if (line.startsWith('- ')) {
      flushPara();
      listItems.push(parseInline(line.slice(2)));
    } else {
      flushList();
      paraLines.push(parseInline(line));
    }
  }
  flushPara();
  flushList();
  return blocks;
}

function renderInline(spans: InlineSpan[], keyPrefix: string) {
  return spans.map((span, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (span.kind) {
      case 'text':
        return <RichText key={key} text={span.text} />;
      case 'bold':
        return <strong key={key}>{renderInline(span.children, key)}</strong>;
      case 'italic':
        return <em key={key}>{renderInline(span.children, key)}</em>;
    }
  });
}

export function BlockText({ text }: { text: string }) {
  const blocks = parseBlockText(text);
  if (blocks.length === 0) return null;
  return (
    <>
      {blocks.map((block, bIdx) => {
        if (block.kind === 'list') {
          return (
            <ul key={bIdx}>
              {block.items.map((item, iIdx) => (
                <li key={iIdx}>{renderInline(item, `l${bIdx}-${iIdx}`)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bIdx}>
            {block.lines.map((line, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInline(line, `p${bIdx}-${lIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}
