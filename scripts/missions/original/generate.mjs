// Fills the `map` / `tokens` / `extraMaps` of scripts/missions/original/orig-NN.json from its `generator` block,
// using the app's own procedural map generator and token placer (loaded through Vite, no server is started).
//   node scripts/missions/original/generate.mjs [orig-07 ...]      rewrite maps + tokens
//   node scripts/missions/original/generate.mjs --check [...]      fail if a file differs from what its seed produces
// The text of a mission is written by hand and is never touched. See README.md next to this file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..', '..');
const args = process.argv.slice(2);
const check = args.includes('--check');
const only = args.filter((a) => !a.startsWith('--'));

const vite = await createServer({ root: ROOT, configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (f) => vite.ssrLoadModule(`/src/${f}`);
const { generateMap, eligibleProceduralTiles, rectangleShape } = await load('generator/mapGenerator.ts');
const { placeTokensDetailed } = await load('generator/tokenPlacer.ts');
const { createRng } = await load('generator/rng.ts');
const { shapesInRange } = await load('generator/shapes.ts');
const { tileExpansion } = await load('data/assetManifest.ts');

/** "3x2" = rectangle; "L5", "T4", "brick6"... = a seeded pick among the generator's irregular outlines of that family and tile count. */
function shapeOf(code, rng) {
  const r = /^(\d)x(\d)$/.exec(code);
  if (r) return rectangleShape(Number(r[1]), Number(r[2]));
  const [, family, n] = /^([A-Za-z-]+)(\d+)$/.exec(code);
  const all = shapesInRange({ minCols: 1, minRows: 1, maxCols: 4, maxRows: 4, kind: 'irregular' }).filter((s) => s.family === family && s.tileCount === Number(n));
  if (!all.length) throw new Error(`no shape ${code}`);
  return rng.pick(all);
}

const r3 = (n) => Math.round(n * 1000) / 1000;
// A generic coloured spawn may be drawn Blue / Green by the placer; only the colours the mission asks for stay (its rules explain them).
const named = (name, keep) => (/^Spawn-(Blue|Green)$/.test(name) && !keep.includes(name.slice(6)) ? 'Spawn-Red' : name);
/** A token centred on the right / bottom edge of a tile with nothing beyond it is moved onto that tile. */
function onBoard(t, tiles) {
  const inside = (u) => t.x >= u.col && t.x < u.col + 1 && t.y >= u.row && t.y < u.row + 1;
  if (tiles.some(inside)) return t;
  const u = tiles.find((v) => t.x >= v.col && t.x <= v.col + 1 && t.y >= v.row && t.y <= v.row + 1);
  return u ? { ...t, x: r3(Math.min(t.x, u.col + 0.845)), y: r3(Math.min(t.y, u.row + 0.845)) } : t;
}
const serialise = (tiles, tokens, keep) => {
  const cells = tiles.map((t) => ({ tileName: t.tileName, col: t.gridX, row: t.gridY, rotation: t.rotation }));
  return {
    map: { tiles: cells },
    tokens: tokens.map((t) => onBoard({ tokenName: named(t.tokenName, keep), x: r3(t.x / 128), y: r3(t.y / 128), rotation: t.rotation }, cells)),
  };
};

/** A key must not sit behind its own lock: the unlocking Objective is swapped (by name) with the Objective farthest from that door. */
function keepKeyOutside(tokens, lock) {
  const door = tokens.find((t) => t.tokenName === `Door-Closed-${lock.door}`);
  const key = tokens.find((t) => t.tokenName === `Objective-${lock.objective}`);
  const far = (t) => Math.hypot(t.x - door.x, t.y - door.y);
  const best = tokens.filter((t) => t.tokenName.startsWith('Objective-')).sort((a, b) => far(b) - far(a))[0];
  if (best !== key) [key.tokenName, best.tokenName] = [best.tokenName, key.tokenName];
  return far(tokens.find((t) => t.tokenName === `Objective-${lock.objective}`)) >= 128;
}

/** Deterministic: the first attempt `seed#k` whose maps build, whose tokens all fit and that uses every listed expansion. */
function generate(g) {
  const pool = eligibleProceduralTiles(g.expansions);
  for (let k = 0; k < 400; k++) {
    const used = new Set();
    const built = [];
    for (const [i, spec] of g.maps.entries()) {
      const rng = createRng(`${g.seed}#${k}/${i}`);
      const shape = shapeOf(spec.shape, rng.fork('shape'));
      const allowed = pool.filter((t) => !used.has(t.replace(/[RV]$/, '')));
      let tiles = null;
      for (const minMouths of shape.tileCount <= 2 ? [2, 1] : [3, 2]) {
        tiles ??= generateMap({ shape, allowedTiles: allowed, forceInclude: spec.include ?? [], minMouths, attempts: 4, rng: rng.fork(`map-${minMouths}`) });
      }
      if (!tiles) break;
      const report = placeTokensDetailed(tiles, { objectives: [], exit: false, crates: 0, cars: 0, doors: false, spawns: 0, ...spec.plan }, rng.fork('tokens'));
      if (report.shortfalls.length) break;
      // Door missions promise at least one locked room.
      if (spec.plan.doors && !report.tokens.some((t) => t.tokenName === 'Door-Closed-Red')) break;
      if (spec.lock && !keepKeyOutside(report.tokens, spec.lock)) break;
      tiles.forEach((t) => used.add(t.tileName.replace(/[RV]$/, '')));
      built.push({ tiles, tokens: report.tokens, keep: spec.plan.spawnColors ?? [] });
    }
    if (built.length !== g.maps.length) continue;
    const mats = new Set(built.flatMap((b) => b.tiles.map((t) => tileExpansion(t.tileName))));
    if (g.expansions.some((e) => e !== 'base' && !mats.has(e))) continue;
    return built.map((b) => serialise(b.tiles, b.tokens, b.keep));
  }
  throw new Error('no attempt satisfies the spec');
}

let bad = 0;
for (const f of fs.readdirSync(HERE).filter((x) => /^orig-\d+\.json$/.test(x)).sort()) {
  if (only.length && !only.includes(f.replace('.json', ''))) continue;
  const file = path.join(HERE, f);
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  let maps;
  try {
    maps = generate(m.generator);
  } catch (e) {
    console.error(`${m.id}: ${e.message}`);
    bad++;
    continue;
  }
  const [main, ...rest] = maps;
  const next = { ...m, map: main.map, tokens: main.tokens };
  if (rest.length) next.extraMaps = rest.map((e, i) => ({ label: m.generator.maps[i + 1].label, ...e }));
  const text = JSON.stringify(next, null, 1) + '\n';
  if (!check) fs.writeFileSync(file, text);
  else if (JSON.stringify(next) !== JSON.stringify(m)) {
    console.error(`${m.id}: map or tokens differ from the generator output`);
    bad++;
  }
}
await vite.close();
if (bad) process.exitCode = 1;
