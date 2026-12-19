/**
 * Pure planning for mission text that does not fit on one page (see
 * print.md "Text flow across columns and pages").
 *
 * The mission text is cut into BLOCKS (title+features, description, materials,
 * heading+intro, one objective, one rule...) whose heights are measured in the
 * DOM at the real column width (useTextFlow.ts). Everything here is plain
 * arithmetic on those heights: fill the left column of a page first, continue
 * at the top of its right column, then on the left column of the next
 * (continuation) page, and so on. Blocks are never cut except when a single
 * block is taller than a whole column (`splitText`).
 */

/** `.page .column` padding (10px top + 10px bottom, print.css) inside a column's height budget. */
export const COLUMN_PADDING = 20;

/** Height of the `.map-page-header` style caption on a continuation page (print.css, 28px). */
export const CONT_HEADER_HEIGHT = 28;

/** Sub-pixel tolerance when comparing summed heights to a capacity. */
const EPS = 0.5;

export interface FlowBlock {
  /** Measured height in px (margins included, see `.flow-block` in print.css). */
  height: number;
  /** A heading that must not be the last thing in a column (it moves with the block after it). */
  keepWithNext?: boolean;
  /**
   * Global column index (0 = left column of page 0, 1 = its right column, 2 = left of page 1...) where this block's
   * SECTION must start: a block reached while the plan is still in an earlier column jumps to that column, leaving the
   * rest of the earlier one empty. Never moves a block earlier; overflow keeps flowing on. Set on a section's first block.
   */
  minColumn?: number;
}

export interface FlowPage {
  /** Block indices in the left column, in order. */
  left: number[];
  right: number[];
  leftHeight: number;
  rightHeight: number;
  /** Height of the `.mission-columns` row: the taller column plus the columns' own padding. */
  columnsHeight: number;
}

export interface FlowPlan {
  pages: FlowPage[];
}

const sumOf = (blocks: FlowBlock[], indices: number[]) => indices.reduce((acc, i) => acc + blocks[i].height, 0);

function toPage(blocks: FlowBlock[], left: number[], right: number[]): FlowPage {
  const leftHeight = sumOf(blocks, left);
  const rightHeight = sumOf(blocks, right);
  return { left, right, leftHeight, rightHeight, columnsHeight: Math.max(leftHeight, rightHeight) + COLUMN_PADDING };
}

/**
 * Plans the text columns. `capacityOf(pageIndex)` is the usable height of one
 * column on that page (page budget minus the column padding). With
 * `balanceLast` the final page's blocks are redistributed over its two columns
 * to make the taller one as short as possible (the same order, a different
 * left/right cut) - used to leave room for the map under the text.
 * When `bandHeight > 0` (a full-width info-box band under the last page's
 * columns) and the band would not fit beneath the last page's taller column,
 * an empty continuation page is appended so the band prints there cleanly.
 */
export function planFlow(
  blocks: FlowBlock[],
  capacityOf: (pageIndex: number) => number,
  balanceLast = false,
  bandHeight = 0,
): FlowPlan {
  const cols: number[][] = [[]];
  let used = 0;
  for (let i = 0; i < blocks.length; i++) {
    const h = blocks[i].height;
    // A section that must start in a later column (Mission layout) jumps there, leaving the rest of this one empty.
    while (cols.length - 1 < (blocks[i].minColumn ?? 0)) {
      cols.push([]);
      used = 0;
    }
    const colIndex = cols.length - 1;
    const cap = capacityOf(Math.floor(colIndex / 2));
    let cur = cols[colIndex];
    if (cur.length > 0 && used + h > cap + EPS) {
      // Column full: trailing headings move with the block that did not fit.
      const carry: number[] = [];
      while (cur.length > 1 && blocks[cur[cur.length - 1]].keepWithNext) carry.unshift(cur.pop()!);
      cols.push(carry);
      cur = carry;
      used = sumOf(blocks, carry);
    }
    cur.push(i);
    used += h;
  }

  const pages: FlowPage[] = [];
  for (let c = 0; c < cols.length; c += 2) pages.push(toPage(blocks, cols[c], cols[c + 1] ?? []));

  if (balanceLast && pages.length > 0) {
    const k = pages.length - 1;
    const last = pages[k];
    const items = [...last.left, ...last.right];
    const cap = capacityOf(k);
    let best = last.left.length;
    let bestMax = Math.max(last.leftHeight, last.rightHeight);
    for (let s = items.length; s >= 0; s--) {
      if (s > 0 && s < items.length && blocks[items[s - 1]].keepWithNext) continue;
      // The first page's left column cannot take a block whose section must start in the right column.
      if (k === 0 && items.slice(0, s).some((i) => (blocks[i].minColumn ?? 0) > 0)) continue;
      const l = sumOf(blocks, items.slice(0, s));
      const r = sumOf(blocks, items.slice(s));
      if (l > cap + EPS || r > cap + EPS) continue;
      const m = Math.max(l, r);
      // Strictly better only: scanning from the largest s makes ties favour the left column.
      if (m < bestMax - EPS) {
        best = s;
        bestMax = m;
      }
    }
    if (best !== last.left.length) pages[k] = toPage(blocks, items.slice(0, best), items.slice(best));
  }

  if (bandHeight > 0 && pages.length > 0) {
    const k = pages.length - 1;
    const last = pages[k];
    const hasContent = last.left.length > 0 || last.right.length > 0;
    if (hasContent && Math.max(last.leftHeight, last.rightHeight) + bandHeight > capacityOf(k) + EPS) {
      pages.push(toPage(blocks, [], []));
    }
  }
  return { pages };
}

/** Free height left on the page that hosts the map below the text (header only on continuation pages). */
export function planAvailableHeight(
  plan: FlowPlan,
  pageContentHeight: number,
  contHeaderHeight = CONT_HEADER_HEIGHT,
  bandHeight = 0,
): number {
  const k = plan.pages.length - 1;
  const last = plan.pages[k];
  return Math.max(0, pageContentHeight - (k > 0 ? contHeaderHeight : 0) - last.columnsHeight - bandHeight);
}

/**
 * Free height under the last page's columns when EVERY page has a `headerHeight` caption row (the extra page,
 * `.cards-page-header`). `planAvailableHeight` is the mission page's variant (header on continuation pages only).
 */
export function planAvailableHeightWithHeader(
  plan: FlowPlan,
  pageContentHeight: number,
  headerHeight: number,
  bandHeight = 0,
): number {
  const last = plan.pages[plan.pages.length - 1];
  return Math.max(0, pageContentHeight - headerHeight - (last ? last.columnsHeight : COLUMN_PADDING) - bandHeight);
}

/**
 * Free height inside the LAST page's right column (its content box, which
 * already excludes the column padding) under its text: where a map placed
 * beside the text ('followObjectivesMapBeside') has to fit.
 */
export function planBesideHeight(plan: FlowPlan, capacityOf: (pageIndex: number) => number, bandHeight = 0): number {
  const k = plan.pages.length - 1;
  return Math.max(0, capacityOf(k) - plan.pages[k].rightHeight - bandHeight);
}

export interface ChooseFlowArgs {
  blocks: FlowBlock[];
  /** Usable column height on page `i` (0 = first page, >= 1 continuation pages). */
  capacityOf: (pageIndex: number) => number;
  /** Printable height of a page (page height minus top/bottom margins). */
  pageContentHeight: number;
  /** `Mission.layout.mapOwnPage`. */
  mode: 'auto' | 'on' | 'off' | undefined;
  /** The (first) map has tiles. Without a map nothing needs to fit, but the placeholder still wants room. */
  hasMap: boolean;
  /** The user hand-tuned map/legend/diagram positions (they were authored against another flow). */
  hasManualLayout: boolean;
  /** Height of the full-width 2-column info-box band printed under the last page's columns (0 when none). */
  bandHeight?: number;
  /**
   * AUTO map decision for a candidate: with `availableHeight` left under the
   * text, does the map want its own page (decideMapOwnPage's threshold)?
   */
  mapWantsOwnPage: (availableHeight: number) => boolean;
}

export interface ChosenFlow {
  plan: FlowPlan;
  /** The main map goes on a page of its own after the text pages. */
  ownPage: boolean;
  /** Free height under the last text page's columns (0 when the map is not there). */
  availableHeight: number;
  balanced: boolean;
  /** The map sits in the last text page's right column ('followObjectivesMapBeside'). */
  mapBeside: boolean;
}

/**
 * Picks the text plan and where the map goes when the text needs the flow.
 *
 * - 'on': map on its own page, columns filled left first.
 * - 'off': map stays under the text; the last page is balanced for the most room.
 * - 'auto' without tiles: balanced (the empty-map placeholder wants room).
 * - 'auto' with a manual map layout: own page (those offsets cannot be
 *   validated against reflowed text; the own-page sheet applies them as-is).
 * - 'auto': literal left-first fill if the map fits under it at an acceptable
 *   scale, else the balanced last page if the map fits then, else own page
 *   with the literal fill.
 */
export function chooseFlowPlan(args: ChooseFlowArgs): ChosenFlow {
  const { blocks, capacityOf, pageContentHeight, mode, hasMap, hasManualLayout, mapWantsOwnPage, bandHeight = 0 } = args;
  const literal = planFlow(blocks, capacityOf, false, bandHeight);
  const balanced = planFlow(blocks, capacityOf, true, bandHeight);
  const result = (plan: FlowPlan, ownPage: boolean, isBalanced: boolean): ChosenFlow => ({
    plan,
    ownPage,
    availableHeight: ownPage ? 0 : planAvailableHeight(plan, pageContentHeight, CONT_HEADER_HEIGHT, bandHeight),
    balanced: isBalanced,
    mapBeside: false,
  });
  if (mode === 'on' && hasMap) return result(literal, true, false);
  if (mode === 'off' || !hasMap) return result(balanced, false, true);
  if (hasManualLayout) return result(literal, true, false);
  if (!mapWantsOwnPage(planAvailableHeight(literal, pageContentHeight, CONT_HEADER_HEIGHT, bandHeight))) return result(literal, false, false);
  if (!mapWantsOwnPage(planAvailableHeight(balanced, pageContentHeight, CONT_HEADER_HEIGHT, bandHeight))) return result(balanced, false, true);
  return result(literal, true, false);
}

/**
 * Text plan and map placement for 'followObjectivesMapBeside' (Mission.rulesLayout).
 * Same decisions as `chooseFlowPlan`, but the flow runs even when the classic
 * layout would fit, the plan is always the literal fill, and the map goes in the
 * last page's right column. `mapWantsOwnPage` receives the room beside the text.
 * First match wins:
 * 1. 'on' with a map: own page.  2. No map / 'off': beside, no own page.
 * 3. Manual layout: beside if it is one page, else own page.
 * 4. 'auto': beside unless the map wants its own page there, then own page.
 */
export function chooseFollowPlan(args: ChooseFlowArgs): ChosenFlow {
  const { blocks, capacityOf, mode, hasMap, hasManualLayout, mapWantsOwnPage, bandHeight = 0 } = args;
  const plan = planFlow(blocks, capacityOf, false, bandHeight);
  const result = (ownPage: boolean): ChosenFlow => ({
    plan,
    ownPage,
    availableHeight: ownPage ? 0 : planBesideHeight(plan, capacityOf, bandHeight),
    balanced: false,
    mapBeside: !ownPage,
  });
  if (mode === 'on' && hasMap) return result(true);
  if (!hasMap || mode === 'off') return result(false);
  if (hasManualLayout) return result(plan.pages.length !== 1);
  return result(mapWantsOwnPage(planBesideHeight(plan, capacityOf, bandHeight)));
}

export interface SplitResult {
  texts: string[];
  heights: number[];
}

/**
 * Cuts a long text at word boundaries into fragments that each fit `cap`.
 * `measure(fragmentIndex, text)` returns the rendered block height for that
 * fragment (the first fragment keeps its title, later ones are continuations,
 * so heights differ by index). Greedy: each fragment takes as many words as
 * still fit (binary search, at least one word).
 *
 * Invariant: words are split on whitespace and inline symbol tokens such as
 * `[d6]` (see richText.tsx) never contain whitespace, so a token is never cut.
 */
export function splitText(
  text: string,
  cap: number,
  measure: (fragmentIndex: number, text: string) => number,
): SplitResult {
  const words = text.trim().match(/\S+\s*/g) ?? [];
  const texts: string[] = [];
  const heights: number[] = [];
  let rest: string[] = words;
  let frag = 0;
  const join = (list: string[]) => list.join('').trimEnd();
  while (rest.length > 0) {
    const whole = join(rest);
    const wholeHeight = measure(frag, whole);
    if (wholeHeight <= cap + EPS || rest.length === 1) {
      texts.push(whole);
      heights.push(wholeHeight);
      break;
    }
    let lo = 1;
    let hi = rest.length - 1;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (measure(frag, join(rest.slice(0, mid))) <= cap + EPS) lo = mid;
      else hi = mid - 1;
    }
    const piece = join(rest.slice(0, lo));
    texts.push(piece);
    heights.push(measure(frag, piece));
    rest = rest.slice(lo);
    frag++;
  }
  return { texts, heights };
}
