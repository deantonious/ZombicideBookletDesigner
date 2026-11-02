/**
 * Seeded, deterministic random number generator (mulberry32) used by every
 * generator module. Never call `Math.random()` in `src/generator` - all
 * randomness must flow from an `Rng` so a seed reproduces a campaign.
 */
export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number;
  pick<T>(arr: readonly T[]): T;
  /** Returns a shuffled copy; the input is not mutated. */
  shuffle<T>(arr: readonly T[]): T[];
  /** Weighted pick; non-positive total weight falls back to a uniform pick. */
  weighted<T>(items: readonly T[], weightFn: (item: T) => number): T;
  chance(p: number): boolean;
  /**
   * An independent child generator derived from this generator's seed and
   * `label`. Does NOT consume state, so forking never changes what the
   * parent produces next - calling fork('x') twice yields identical streams.
   */
  fork(label: string): Rng;
}

function hashString(str: string): number {
  // xmur3-style string hash -> 32 bit seed
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export function createRng(seed: number | string): Rng {
  const key = String(seed);
  let state = (typeof seed === 'number' ? seed >>> 0 : hashString(key)) || 1;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const rng: Rng = {
    next,
    int(min, max) {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return lo + Math.floor(next() * (hi - lo + 1));
    },
    pick(arr) {
      if (arr.length === 0) throw new Error('rng.pick: empty array');
      return arr[Math.floor(next() * arr.length)];
    },
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    weighted(items, weightFn) {
      if (items.length === 0) throw new Error('rng.weighted: empty array');
      const weights = items.map((it) => Math.max(0, weightFn(it)));
      const total = weights.reduce((a, b) => a + b, 0);
      if (total <= 0) return items[Math.floor(next() * items.length)];
      let r = next() * total;
      for (let i = 0; i < items.length; i++) {
        r -= weights[i];
        if (r < 0) return items[i];
      }
      return items[items.length - 1];
    },
    chance(p) {
      return next() < p;
    },
    fork(label) {
      return createRng(`${key}/${label}`);
    },
  };
  return rng;
}

/** Short base36 seed string for "new random seed" buttons. Uses Math.random on purpose (not part of generation). */
export function randomSeed(): string {
  return Math.floor(Math.random() * 36 ** 6)
    .toString(36)
    .padStart(6, '0');
}
