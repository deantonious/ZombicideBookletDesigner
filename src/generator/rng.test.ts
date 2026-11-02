import { describe, expect, it } from 'vitest';
import { createRng, randomSeed } from './rng';

describe('rng', () => {
  it('is deterministic for the same seed and differs across seeds', () => {
    const a = createRng('abc');
    const b = createRng('abc');
    const c = createRng('abd');
    const sa = Array.from({ length: 10 }, () => a.next());
    expect(Array.from({ length: 10 }, () => b.next())).toEqual(sa);
    expect(Array.from({ length: 10 }, () => c.next())).not.toEqual(sa);
    expect(sa.every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('int stays in range and shuffle does not mutate', () => {
    const r = createRng(7);
    for (let i = 0; i < 200; i++) {
      const v = r.int(3, 5);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(5);
    }
    const src = [1, 2, 3, 4, 5, 6];
    const out = r.shuffle(src);
    expect(src).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...out].sort()).toEqual(src);
  });

  it('weighted never picks zero-weight items; fork is stable and non-consuming', () => {
    const r = createRng('w');
    for (let i = 0; i < 100; i++) expect(r.weighted(['a', 'b'], (x) => (x === 'a' ? 0 : 1))).toBe('b');
    const x = createRng('f');
    const y = createRng('f');
    x.fork('one');
    expect(x.next()).toBe(y.next());
    expect(createRng('f').fork('k').next()).toBe(createRng('f').fork('k').next());
    expect(createRng('f').fork('k').next()).not.toBe(createRng('f').fork('j').next());
  });

  it('randomSeed returns a short base36 string', () => {
    expect(randomSeed()).toMatch(/^[0-9a-z]{6}$/);
  });
});
