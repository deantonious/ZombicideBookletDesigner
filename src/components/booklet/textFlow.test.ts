import { describe, expect, it } from 'vitest';
import {
  COLUMN_PADDING,
  CONT_HEADER_HEIGHT,
  chooseFlowPlan,
  chooseFollowPlan,
  planAvailableHeight,
  planBesideHeight,
  planAvailableHeightWithHeader,
  planFlow,
  splitText,
  type FlowBlock,
} from './textFlow';

const blocks = (...heights: number[]): FlowBlock[] => heights.map((height) => ({ height }));
const cap = (n: number) => () => n;

describe('planFlow minColumn', () => {
  const withMin = (list: Array<[number, number?]>): FlowBlock[] =>
    list.map(([height, minColumn]) => ({ height, ...(minColumn !== undefined ? { minColumn } : {}) }));

  it('jumps to the right column and leaves the rest of the left one empty', () => {
    const plan = planFlow(withMin([[30], [30], [30, 1], [30]]), cap(100));
    expect(plan.pages[0].left).toEqual([0, 1]);
    expect(plan.pages[0].right).toEqual([2, 3]);
  });

  it('a section already past its column keeps flowing (never starts earlier, nothing is cut)', () => {
    // 3 blocks of 60 overflow the left column into the right one; the section marked 1 just continues there.
    const plan = planFlow(withMin([[60], [60], [30, 1], [30]]), cap(100));
    expect(plan.pages[0].left).toEqual([0]);
    expect(plan.pages[0].right).toEqual([1, 2]);
    expect(plan.pages[1].left).toEqual([3]);
  });

  it('a section that overflows its column continues on the next page', () => {
    const plan = planFlow(withMin([[40], [60, 1], [60], [60]]), cap(100));
    expect(plan.pages[0].left).toEqual([0]);
    expect(plan.pages[0].right).toEqual([1]);
    expect(plan.pages[1].left).toEqual([2]);
  });

  it('balanceLast never pulls a right-column section into the left column', () => {
    const plan = planFlow(withMin([[40], [40, 1]]), cap(100), true);
    expect(plan.pages[0].left).toEqual([0]);
    expect(plan.pages[0].right).toEqual([1]);
    // without the constraint the balance may split differently; with no minColumn it still balances
    const free = planFlow(blocks(40, 40), cap(100), true);
    expect(free.pages[0].left.length + free.pages[0].right.length).toBe(2);
  });

  it('planAvailableHeightWithHeader counts the header on every page', () => {
    const plan = planFlow(blocks(40), cap(100));
    expect(planAvailableHeightWithHeader(plan, 500, 38)).toBe(500 - 38 - (40 + COLUMN_PADDING));
  });
});

describe('planFlow', () => {
  it('fills the left column first, then the right, then a new page', () => {
    // capacity 100: 40+40 | 40+40 | next page left: 40
    const plan = planFlow(blocks(40, 40, 40, 40, 40), cap(100));
    expect(plan.pages.map((p) => [p.left, p.right])).toEqual([
      [
        [0, 1],
        [2, 3],
      ],
      [[4], []],
    ]);
    expect(plan.pages[0].leftHeight).toBe(80);
    expect(plan.pages[1].columnsHeight).toBe(40 + COLUMN_PADDING);
  });

  it('keeps everything in the left column when it fits', () => {
    const plan = planFlow(blocks(30, 30), cap(100));
    expect(plan.pages).toHaveLength(1);
    expect(plan.pages[0].left).toEqual([0, 1]);
    expect(plan.pages[0].right).toEqual([]);
  });

  it('uses the capacity of the page each column is on', () => {
    // page 0 holds 100, continuation pages only 50
    const plan = planFlow(blocks(70, 70, 40, 40, 40, 40), (k) => (k === 0 ? 100 : 50));
    expect(plan.pages[0].left).toEqual([0]);
    expect(plan.pages[0].right).toEqual([1]);
    expect(plan.pages[1].left).toEqual([2]);
    expect(plan.pages[1].right).toEqual([3]);
    expect(plan.pages[2].left).toEqual([4]);
    expect(plan.pages[2].right).toEqual([5]);
  });

  it('moves a trailing heading together with the block that did not fit', () => {
    const b: FlowBlock[] = [{ height: 50 }, { height: 20, keepWithNext: true }, { height: 40 }];
    const plan = planFlow(b, cap(80));
    expect(plan.pages[0].left).toEqual([0]);
    expect(plan.pages[0].right).toEqual([1, 2]);
  });

  it('never loses or duplicates a block', () => {
    const heights = [10, 90, 33, 70, 5, 5, 60, 95, 1, 40, 40, 40, 40];
    const plan = planFlow(blocks(...heights), cap(100));
    const all = plan.pages.flatMap((p) => [...p.left, ...p.right]);
    expect(all).toEqual(heights.map((_, i) => i));
  });

  it('puts an oversized block alone in its column instead of looping', () => {
    const plan = planFlow(blocks(30, 500, 30), cap(100));
    const all = plan.pages.flatMap((p) => [...p.left, ...p.right]);
    expect(all).toEqual([0, 1, 2]);
  });

  it('handles no blocks', () => {
    expect(planFlow([], cap(100)).pages).toHaveLength(1);
  });

  describe('balanceLast', () => {
    it('evens out the last page only', () => {
      // page 0 is full (60+40 | 100); the last page 30,30,30,30 becomes 60 | 60
      const plan = planFlow(blocks(60, 40, 100, 30, 30, 30, 30), cap(100), true);
      expect(plan.pages[0].left).toEqual([0, 1]);
      expect(plan.pages[0].right).toEqual([2]);
      expect(plan.pages[1].left).toEqual([3, 4]);
      expect(plan.pages[1].right).toEqual([5, 6]);
    });

    it('shortens a one-page text and never exceeds the capacity', () => {
      const plan = planFlow(blocks(70, 20, 20), cap(100), true);
      expect(plan.pages).toHaveLength(1);
      expect(plan.pages[0].leftHeight).toBeLessThanOrEqual(100);
      expect(plan.pages[0].rightHeight).toBeLessThanOrEqual(100);
      expect(plan.pages[0].columnsHeight).toBeLessThan(70 + 20 + 20 + COLUMN_PADDING);
    });

    it('does not split between a heading and its block', () => {
      const b: FlowBlock[] = [{ height: 40 }, { height: 20, keepWithNext: true }, { height: 40 }];
      const plan = planFlow(b, cap(100), true);
      const [page] = plan.pages;
      // the best cut would be after block 1, but that is a heading: cut after block 0 instead
      expect(page.left).toEqual([0]);
      expect(page.right).toEqual([1, 2]);
    });
  });
});

describe('planAvailableHeight', () => {
  it('subtracts the last page columns, plus the caption on continuation pages', () => {
    const plan = planFlow(blocks(40, 40, 40, 40, 40), cap(100));
    expect(planAvailableHeight(plan, 500)).toBe(500 - CONT_HEADER_HEIGHT - (40 + COLUMN_PADDING));
    const one = planFlow(blocks(40), cap(100));
    expect(planAvailableHeight(one, 500)).toBe(500 - (40 + COLUMN_PADDING));
  });
});

describe('chooseFlowPlan', () => {
  const base = {
    // capacity 100 per column: page 0 = 100 | 60+... ; the last page holds the remaining 60s
    blocks: blocks(100, 100, 30, 30, 30, 30),
    capacityOf: cap(100),
    pageContentHeight: 400,
    mode: 'auto' as const,
    hasMap: true,
    hasManualLayout: false,
    mapWantsOwnPage: () => false,
  };

  it('keeps the map under the literal left-first fill when it fits', () => {
    const r = chooseFlowPlan(base);
    expect(r.ownPage).toBe(false);
    expect(r.balanced).toBe(false);
    expect(r.availableHeight).toBeGreaterThan(0);
  });

  it('balances the last page when that is what lets the map fit', () => {
    const literal = planFlow(base.blocks, base.capacityOf, false);
    const balanced = planFlow(base.blocks, base.capacityOf, true);
    const threshold = (planAvailableHeight(literal, 400) + planAvailableHeight(balanced, 400)) / 2;
    expect(planAvailableHeight(balanced, 400)).toBeGreaterThan(planAvailableHeight(literal, 400));
    const r = chooseFlowPlan({ ...base, mapWantsOwnPage: (avail) => avail < threshold });
    expect(r.ownPage).toBe(false);
    expect(r.balanced).toBe(true);
  });

  it('falls back to its own map page, with the literal fill, when nothing fits', () => {
    const r = chooseFlowPlan({ ...base, mapWantsOwnPage: () => true });
    expect(r.ownPage).toBe(true);
    expect(r.balanced).toBe(false);
  });

  it("honours mapOwnPage 'on' and 'off'", () => {
    expect(chooseFlowPlan({ ...base, mode: 'on' }).ownPage).toBe(true);
    const off = chooseFlowPlan({ ...base, mode: 'off', mapWantsOwnPage: () => true });
    expect(off.ownPage).toBe(false);
    expect(off.balanced).toBe(true);
  });

  it('sends a map with hand-tuned layout to its own page (auto)', () => {
    expect(chooseFlowPlan({ ...base, hasManualLayout: true }).ownPage).toBe(true);
  });

  it('never gives an empty map its own page', () => {
    const r = chooseFlowPlan({ ...base, hasMap: false, mode: 'on', mapWantsOwnPage: () => true });
    expect(r.ownPage).toBe(false);
  });
});

describe('planBesideHeight', () => {
  it('is the free height of the last right column, floored at 0', () => {
    const plan = planFlow(blocks(100, 40), cap(100));
    expect(planBesideHeight(plan, cap(100))).toBe(60);
    expect(planBesideHeight(planFlow(blocks(30), cap(100)), cap(100))).toBe(100);
    expect(planBesideHeight(plan, cap(20))).toBe(0);
  });
});

describe('chooseFollowPlan', () => {
  const base = {
    blocks: blocks(40, 40, 40, 40),
    capacityOf: cap(200),
    pageContentHeight: 400,
    mode: 'auto' as const,
    hasMap: true,
    hasManualLayout: false,
    mapWantsOwnPage: () => false,
  };

  it('literal fill, map in the right column with its room', () => {
    const r = chooseFollowPlan({ ...base, capacityOf: cap(100) });
    expect(r.plan).toEqual(planFlow(base.blocks, cap(100)));
    expect(r.mapBeside).toBe(true);
    expect(r.availableHeight).toBe(planBesideHeight(r.plan, cap(100)));
  });

  it('auto sends the map to its own page, with the literal fill and no beside', () => {
    const r = chooseFollowPlan({ ...base, mapWantsOwnPage: () => true });
    expect(r.ownPage).toBe(true);
    expect(r.mapBeside).toBe(false);
    expect(r.availableHeight).toBe(0);
    expect(r.plan).toEqual(planFlow(base.blocks, base.capacityOf));
  });

  it('passes the room of the candidate placement to mapWantsOwnPage', () => {
    const seen: number[] = [];
    chooseFollowPlan({
      ...base,
      capacityOf: cap(100),
      mapWantsOwnPage: (h) => {
        seen.push(h);
        return false;
      },
    });
    expect(seen).toEqual([planBesideHeight(planFlow(base.blocks, cap(100)), cap(100))]);
  });

  it("'on' forces the own page; 'off' and no-map never do", () => {
    expect(chooseFollowPlan({ ...base, mode: 'on' }).ownPage).toBe(true);
    const off = chooseFollowPlan({ ...base, mode: 'off', mapWantsOwnPage: () => true });
    expect(off.ownPage).toBe(false);
    expect(off.mapBeside).toBe(true);
    const none = chooseFollowPlan({ ...base, hasMap: false, mode: 'on', mapWantsOwnPage: () => true });
    expect(none.ownPage).toBe(false);
    expect(none.mapBeside).toBe(true);
  });

  it('manual layout: one page keeps the map, several pages use the own page', () => {
    const one = chooseFollowPlan({ ...base, hasManualLayout: true, mapWantsOwnPage: () => true });
    expect(one.ownPage).toBe(false);
    expect(one.mapBeside).toBe(true);
    const many = chooseFollowPlan({
      ...base,
      hasManualLayout: true,
      blocks: blocks(100, 100, 30, 30, 30, 30),
      capacityOf: cap(100),
    });
    expect(many.ownPage).toBe(true);
    expect(many.mapBeside).toBe(false);
  });

  it('chooseFlowPlan never reports a beside map', () => {
    expect(chooseFlowPlan({ ...base }).mapBeside).toBe(false);
  });
});

describe('splitText', () => {
  // 10 chars per line, 10px per line, +5px block chrome
  const measure = (_frag: number, text: string) => Math.ceil(text.length / 10) * 10 + 5;

  it('returns one fragment when the text fits', () => {
    const r = splitText('short text', 100, measure);
    expect(r.texts).toEqual(['short text']);
  });

  it('cuts at word boundaries into fragments that each fit, losing nothing', () => {
    const text = Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ');
    const r = splitText(text, 55, measure);
    expect(r.texts.length).toBeGreaterThan(2);
    for (const h of r.heights.slice(0, -1)) expect(h).toBeLessThanOrEqual(55.5);
    expect(r.texts.join(' ')).toBe(text);
    r.texts.forEach((t) => expect(t).toBe(t.trim()));
  });

  it('always makes progress, even if one word is taller than the cap', () => {
    const long = 'a'.repeat(200);
    const r = splitText(`${long} tail`, 20, measure);
    expect(r.texts.join(' ')).toBe(`${long} tail`);
  });
});

describe('info-box bandHeight', () => {
  it('bandHeight 0 is identical to omitting it', () => {
    const a = planFlow(blocks(40, 40, 40), cap(100), false);
    const b = planFlow(blocks(40, 40, 40), cap(100), false, 0);
    expect(b).toEqual(a);
    expect(planAvailableHeight(a, 400, CONT_HEADER_HEIGHT, 0)).toBe(planAvailableHeight(a, 400));
    expect(planAvailableHeightWithHeader(a, 400, 38, 0)).toBe(planAvailableHeightWithHeader(a, 400, 38));
  });

  it('keeps the band on the last page when it fits below the taller column', () => {
    const plan = planFlow(blocks(40, 20), cap(100), false, 30);
    expect(plan.pages).toHaveLength(1);
    expect(planAvailableHeight(plan, 200, CONT_HEADER_HEIGHT, 30)).toBe(200 - (60 + COLUMN_PADDING) - 30);
  });

  it('pushes the band onto a new empty continuation page when the last page is nearly full', () => {
    const plan = planFlow(blocks(80, 40), cap(100), false, 30);
    expect(plan.pages).toHaveLength(2);
    expect(plan.pages[0].left).toEqual([0]);
    expect(plan.pages[0].right).toEqual([1]);
    expect(plan.pages[1]).toEqual({ left: [], right: [], leftHeight: 0, rightHeight: 0, columnsHeight: COLUMN_PADDING });
    // Room on the continuation page subtracts its caption and the band height.
    expect(planAvailableHeight(plan, 300, CONT_HEADER_HEIGHT, 30)).toBe(300 - CONT_HEADER_HEIGHT - COLUMN_PADDING - 30);
  });

  it('chooseFlowPlan subtracts bandHeight from availableHeight and forwards it to mapWantsOwnPage', () => {
    const seen: number[] = [];
    const r = chooseFlowPlan({
      blocks: blocks(40, 20),
      capacityOf: cap(100),
      pageContentHeight: 200,
      mode: 'auto',
      hasMap: true,
      hasManualLayout: false,
      bandHeight: 30,
      mapWantsOwnPage: (avail) => {
        seen.push(avail);
        return false;
      },
    });
    expect(r.ownPage).toBe(false);
    expect(r.availableHeight).toBe(200 - (60 + COLUMN_PADDING) - 30);
    expect(seen).toEqual([r.availableHeight]);
  });

  it('planAvailableHeightWithHeader subtracts bandHeight', () => {
    const plan = planFlow(blocks(40), cap(100), false, 20);
    expect(planAvailableHeightWithHeader(plan, 500, 38, 20)).toBe(500 - 38 - (40 + COLUMN_PADDING) - 20);
  });
});
