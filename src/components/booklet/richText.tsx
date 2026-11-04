import { createElement, type ReactNode } from 'react';
import { tokenImageUrl } from '../../data/assetManifest';
import { useTranslation } from '../../i18n/LocaleContext';

/**
 * Inline symbols inside mission text. Stored as plain-text tokens in the
 * existing string fields: `[d1]`..`[d6]` for dice, `[noise]` etc. for icons.
 * Matching is case-sensitive (lowercase only); an unknown `[...]` stays literal.
 * Tokens never contain whitespace, so `splitText` (which splits on whitespace)
 * can never cut one in half.
 */
export interface SymbolDef {
  token: string; // without brackets
  label: string; // i18n key
  kind: 'die' | 'image';
  pips?: number;
  tokenName?: string; // TOKEN_NAMES entry for kind 'image'
  aspect?: number; // image width / height (from the PNG), so layout is right before load
}

export const TEXT_SYMBOLS: SymbolDef[] = [
  ...[1, 2, 3, 4, 5, 6].map((n): SymbolDef => ({ token: `d${n}`, label: `symbols.d${n}`, kind: 'die', pips: n })),
  { token: 'noise', label: 'symbols.noise', kind: 'image', tokenName: 'Noise Token', aspect: 1 },
  { token: 'door', label: 'symbols.door', kind: 'image', tokenName: 'Door-Closed-White', aspect: 62 / 68 },
  { token: 'objective', label: 'symbols.objective', kind: 'image', tokenName: 'Objective-White', aspect: 100 / 71 },
  { token: 'objective-red', label: 'symbols.objectiveRed', kind: 'image', tokenName: 'Objective-Red', aspect: 50 / 36 },
  { token: 'objective-blue', label: 'symbols.objectiveBlue', kind: 'image', tokenName: 'Objective-Blue', aspect: 50 / 36 },
  { token: 'objective-green', label: 'symbols.objectiveGreen', kind: 'image', tokenName: 'Objective-Green', aspect: 50 / 36 },
  { token: 'spawn', label: 'symbols.spawn', kind: 'image', tokenName: 'Spawn-Red', aspect: 50 / 27 },
  { token: 'exit', label: 'symbols.exit', kind: 'image', tokenName: 'Exit', aspect: 50 / 27 },
];

const BY_TOKEN = new Map(TEXT_SYMBOLS.map((s) => [s.token, s]));
const TOKEN_RE = /\[([a-z0-9-]+)\]/g;

export function symbolText(def: SymbolDef): string {
  return `[${def.token}]`;
}

/** Splits text into literal strings and known symbols. Unknown `[...]` stays literal. */
export function parseRichText(text: string): Array<string | SymbolDef> {
  const out: Array<string | SymbolDef> = [];
  let last = 0;
  let buf = '';
  for (const m of text.matchAll(TOKEN_RE)) {
    const def = BY_TOKEN.get(m[1]);
    if (!def) continue;
    buf += text.slice(last, m.index);
    if (buf) out.push(buf);
    buf = '';
    out.push(def);
    last = m.index + m[0].length;
  }
  buf += text.slice(last);
  if (buf) out.push(buf);
  return out;
}

// Standard pip layouts on a 3x3 grid (indices 0..8, row-major).
const PIP_GRID: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

interface ElDesc {
  tag: string;
  attrs: Record<string, string>;
  children: Array<ElDesc | string>;
}

function symbolDesc(def: SymbolDef, title: string): ElDesc {
  let inner: ElDesc;
  if (def.kind === 'die') {
    inner = {
      tag: 'svg',
      attrs: { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
      children: [
        { tag: 'rect', attrs: { x: '0.5', y: '0.5', width: '23', height: '23', rx: '5', fill: '#000' }, children: [] },
        ...(PIP_GRID[def.pips ?? 1] ?? []).map(
          (i): ElDesc => ({
            tag: 'circle',
            attrs: { cx: String(6 + (i % 3) * 6), cy: String(6 + Math.floor(i / 3) * 6), r: '2.1', fill: '#fff' },
            children: [],
          }),
        ),
      ],
    };
  } else {
    inner = { tag: 'img', attrs: { src: tokenImageUrl(def.tokenName ?? ''), alt: '', draggable: 'false' }, children: [] };
  }
  if (def.kind === 'die') return { tag: 'span', attrs: { class: 'text-symbol', title }, children: [inner] };
  const aspect = def.aspect ?? 1;
  return { tag: 'span', attrs: { class: 'text-symbol text-symbol--image', title, style: `--aspect:${aspect.toFixed(4)}` }, children: [inner] };
}

/** Single source of truth for both renderers. `translate` maps an i18n key to a title. */
function describe(text: string, translate: (key: string) => string): Array<ElDesc | string> {
  return parseRichText(text).map((p) => (typeof p === 'string' ? p : symbolDesc(p, translate(p.label))));
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function toDom(d: ElDesc | string, doc: Document, parentNs?: string): Node {
  if (typeof d === 'string') return doc.createTextNode(d);
  const ns = d.tag === 'svg' ? SVG_NS : parentNs;
  const el = ns ? doc.createElementNS(ns, d.tag) : doc.createElement(d.tag);
  for (const [k, v] of Object.entries(d.attrs)) el.setAttribute(k, v);
  d.children.forEach((c) => el.appendChild(toDom(c, doc, ns)));
  return el;
}

function toReact(d: ElDesc | string, key: number): ReactNode {
  if (typeof d === 'string') return d;
  const props: Record<string, unknown> = { key };
  for (const [k, v] of Object.entries(d.attrs)) {
    if (k === 'style') {
      props.style = Object.fromEntries(v.split(';').filter(Boolean).map((p) => p.split(':') as [string, string]));
      continue;
    }
    props[k === 'class' ? 'className' : k === 'aria-hidden' ? 'aria-hidden' : k] = v;
  }
  if (d.tag === 'img') props.draggable = false;
  return createElement(d.tag, props, ...d.children.map((c, i) => toReact(c, i)));
}

// The imperative path (text-flow measurement) has no i18n hook; titles don't
// affect layout, so it falls back to the bare key.
const keyTitle = (key: string) => key;

export function RichText({ text }: { text: string }) {
  const { t } = useTranslation();
  return <>{describe(text, t).map((d, i) => toReact(d, i))}</>;
}

/** Imperative twin of <RichText>: clears `el` and builds the identical DOM. */
export function fillRichText(el: HTMLElement, text: string, translate: (key: string) => string = keyTitle): void {
  el.textContent = '';
  for (const d of describe(text, translate)) el.appendChild(toDom(d, el.ownerDocument));
}
