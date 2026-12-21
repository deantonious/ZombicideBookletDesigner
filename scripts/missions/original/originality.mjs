// Originality measures shared by src/data/originalMissions.test.ts and check-originality.mjs.
export const RUN = 8; // words

/** Stock rules phrasing of the game, which any mission may use. Keep this short. */
export const STOCK_PHRASES = ['as long as there are no zombies in it', 'at the end of their turn as long as'];

const words = (s) => s.toLowerCase().replace(/[’']/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
const textsOf = (m) => [m.intro, ...m.objectives, ...m.specialRules.map((r) => r.description)];
const shingles = (t) => {
  const w = words(t);
  return Array.from({ length: Math.max(0, w.length - RUN + 1) }, (_, i) => w.slice(i, i + RUN).join(' '));
};
const stock = STOCK_PHRASES.map((p) => words(p).join(' '));

/** `${id} ~ ${otherId}: run` for every run of RUN words a mission of `mine` shares with another mission of `corpus`. */
export function sharedRuns(mine, corpus) {
  const where = new Map();
  for (const m of corpus) for (const t of textsOf(m)) for (const s of shingles(t)) (where.get(s) ?? where.set(s, new Set()).get(s)).add(m.id);
  const out = [];
  for (const m of mine) {
    for (const t of textsOf(m)) {
      for (const s of shingles(t)) {
        const other = [...(where.get(s) ?? [])].find((id) => id !== m.id);
        if (other && !stock.some((p) => s.includes(p))) out.push(`${m.id} ~ ${other}: ${s}`);
      }
    }
  }
  return out;
}

/** Per printed map of a mission, its layout in all four orientations (first entry = as drawn). */
export function boardKeys(m) {
  return [m.tiles, ...(m.extraMaps ?? []).map((e) => e.tiles)]
    .filter((tiles) => tiles.length > 0)
    .map((tiles) => {
      const out = [];
      let cur = tiles.map((t) => ({ n: t.tileName, x: t.gridX, y: t.gridY, r: t.rotation }));
      for (let turn = 0; turn < 4; turn++) {
        const mx = Math.min(...cur.map((t) => t.x));
        const my = Math.min(...cur.map((t) => t.y));
        out.push(cur.map((t) => `${t.n}@${t.x - mx},${t.y - my}r${t.r}`).sort().join(' '));
        const maxY = Math.max(...cur.map((t) => t.y));
        cur = cur.map((t) => ({ n: t.n, x: maxY - t.y, y: t.x, r: (t.r + 90) % 360 }));
      }
      return out;
    });
}
