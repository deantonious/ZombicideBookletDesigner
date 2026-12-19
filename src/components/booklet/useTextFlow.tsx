import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { fillRichText } from './richText';
import { splitText } from './textFlow';
import { scaleOf } from './previewScale';

/**
 * One piece of mission text that can be placed in a column (title+features,
 * description, materials, a heading, one objective, one rule...). `render`
 * returns the block's content; `text` (if any) is the long text inside it that
 * may be cut into fragments when the whole block is taller than a column
 * (`render(fragmentText, isContinuation)`). The element carrying that text
 * must have `data-flow-text`.
 */
export interface TextBlockSpec {
  key: string;
  keepWithNext?: boolean;
  /** Global column where this block's section must start (see FlowBlock.minColumn in textFlow.ts). */
  minColumn?: number;
  text?: string;
  render: (text?: string, continued?: boolean) => ReactNode;
}

/** A measured block (or fragment of a split one) in reading order. */
export interface FlowBlockInstance {
  specIndex: number;
  fragment: number;
  text?: string;
  key: string;
  height: number;
  keepWithNext?: boolean;
  minColumn?: number;
}

export interface TextMeasure {
  /** Height of the classic two-column layout (left: intro+objectives, right: rules), padding included. */
  naturalHeight: number;
  /** Height of the full-width 2-column info-box band (`[data-flow-band]`), margins included (0 when absent). */
  bandHeight: number;
  blocks: FlowBlockInstance[];
  /** Keys of the specs this was measured for (stale when the spec list changed). */
  specKeys: string;
}

/** Wrapper of one block; `display: flow-root` in print.css so its margins stay inside its measured height. */
export function FlowBlockView({ spec, text, continued }: { spec: TextBlockSpec; text?: string; continued?: boolean }) {
  return (
    <div className={continued ? 'flow-block flow-cont' : 'flow-block'} data-flow-block={spec.key}>
      {spec.render(text, continued)}
    </div>
  );
}

/** Identity of a spec list (keys + column constraints): a measurement is stale when this differs. */
export function specKeysOf(specs: TextBlockSpec[]): string {
  return specs.map((s) => `${s.key}${s.minColumn ? `@${s.minColumn}` : ''}`).join('|');
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Measures the mission text in a hidden copy of the page (`rootRef`: a
 * `.flow-measure` element holding a `[data-flow-natural]` classic column row and
 * a `[data-flow-stack]` row whose first column stacks every block). The real
 * pages render the same blocks, so the numbers are exact for print and preview
 * alike. Blocks taller than `maxBlockHeight` that carry `text` are cut into
 * fragments by probing clones of the block with shorter text.
 *
 * Runs after every commit (cheap, deduplicated by signature) plus on resize
 * and when web fonts finish loading. Returns null until the first measurement.
 */
export function useTextFlow(
  rootRef: RefObject<HTMLDivElement | null>,
  specs: TextBlockSpec[],
  maxBlockHeight: number,
): TextMeasure | null {
  const [measure, setMeasure] = useState<TextMeasure | null>(null);
  const lastSignature = useRef('');
  const latest = useRef({ specs, maxBlockHeight });
  latest.current = { specs, maxBlockHeight };

  function run() {
    const root = rootRef.current;
    if (!root || root.offsetWidth === 0) return;
    const { specs: currentSpecs, maxBlockHeight: cap } = latest.current;
    const naturalEl = root.querySelector<HTMLElement>('[data-flow-natural]');
    const stack = root.querySelector<HTMLElement>('[data-flow-stack] > .column');
    if (!naturalEl || !stack) return;
    const els = new Map<string, HTMLElement>();
    stack.querySelectorAll<HTMLElement>('[data-flow-block]').forEach((el) => els.set(el.dataset.flowBlock ?? '', el));
    if (els.size !== currentSpecs.length) return; // DOM not caught up with the specs yet
    const s = scaleOf(root);

    const probe = (key: string, fragment: number, text: string): number => {
      const el = els.get(key);
      if (!el) return 0;
      const clone = el.cloneNode(true) as HTMLElement;
      clone.classList.toggle('flow-cont', fragment > 0);
      const textEl = clone.querySelector<HTMLElement>('[data-flow-text]');
      // Must render symbols exactly like <RichText> so measured heights match.
      // Tokens like [d6] contain no whitespace, so splitText never cuts one.
      if (textEl) fillRichText(textEl, text);
      stack.appendChild(clone);
      const h = clone.getBoundingClientRect().height / s;
      stack.removeChild(clone);
      return h;
    };

    const blocks: FlowBlockInstance[] = [];
    currentSpecs.forEach((spec, specIndex) => {
      const el = els.get(spec.key);
      const height = round(el ? el.getBoundingClientRect().height / s : 0);
      if (spec.text && height > cap) {
        const { texts, heights } = splitText(spec.text, cap, (frag, text) => probe(spec.key, frag, text));
        if (texts.length > 1) {
          texts.forEach((text, fragment) =>
            blocks.push({
              specIndex,
              fragment,
              text,
              key: `${spec.key}#${fragment}`,
              height: round(heights[fragment]),
              // Only the last fragment keeps the spec's own keep-with-next.
              keepWithNext: fragment === texts.length - 1 ? spec.keepWithNext : false,
              ...(fragment === 0 && spec.minColumn ? { minColumn: spec.minColumn } : {}),
            }),
          );
          return;
        }
      }
      blocks.push({
        specIndex,
        fragment: 0,
        key: spec.key,
        height,
        keepWithNext: spec.keepWithNext,
        ...(spec.minColumn ? { minColumn: spec.minColumn } : {}),
      });
    });

    const bandEl = root.querySelector<HTMLElement>('[data-flow-band]');
    const next: TextMeasure = {
      naturalHeight: round(naturalEl.getBoundingClientRect().height / s),
      bandHeight: round(bandEl ? bandEl.getBoundingClientRect().height / s : 0),
      blocks,
      specKeys: specKeysOf(currentSpecs),
    };
    const signature = JSON.stringify(next);
    if (signature === lastSignature.current) return;
    lastSignature.current = signature;
    setMeasure(next);
  }

  // After every commit: text edits, locale and setting changes all re-render here.
  useLayoutEffect(() => {
    run();
  });

  // Reflows a render alone would not cause: web fonts finishing, container resizes.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(run);
    observer.observe(root);
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) run();
    });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootRef]);

  return measure;
}
