#!/usr/bin/env node
// Per-mission brief for the vision pass: node scripts/missions/token-brief.mjs [--table] [id ...]
//   default: tiles, current token counts by kind, objective + rule text (what the printed map should show)
//   --table: one line per mission (map-ready, tokens by kind) = the before/after table in tokens-vision/README.md
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { MISSION_LIBRARY } = await import(pathToFileURL(path.join(HERE, '..', '..', 'src', 'data', 'missionLibrary.generated.ts')).href);
const args = process.argv.slice(2);
const table = args.includes('--table');
const ids = args.filter((a) => !a.startsWith('--'));
const KINDS = ['Spawn-StartingSpawn', 'Spawn-', 'Survivor Starting Zone', 'Exit', 'Door-', 'Objective-', 'Pimweapon Crate', 'Car-', 'Zombie-', 'Noise', 'Other'];
function kinds(tokens) {
  const c = {};
  for (const t of tokens) {
    const k = KINDS.find((k) => k !== 'Other' && t.tokenName.startsWith(k)) ?? 'Other';
    c[k] = (c[k] ?? 0) + 1;
  }
  return c;
}
const short = (c) => Object.entries(c).map(([k, v]) => `${k.replace('Spawn-StartingSpawn', 'SS').replace('Spawn-', 'Sp').replace('Survivor Starting Zone', 'St').replace('Door-', 'Dr').replace('Objective-', 'Ob').replace('Pimweapon Crate', 'Cr').replace('Car-', 'Car').replace('Zombie-', 'Z')}${v}`).join(' ');
const all = (m) => [...(m.tokens ?? []), ...(m.extraMaps ?? []).flatMap((e) => e.tokens ?? [])];
for (const m of MISSION_LIBRARY) {
  if (ids.length && !ids.includes(m.id)) continue;
  const toks = all(m);
  if (table) {
    console.log(`${m.id}\t${m.mapReady ? 'ready' : 'no-map'}\t${toks.length}\t${short(kinds(toks))}`);
    continue;
  }
  console.log(`=== ${m.id} ${m.title} (mapReady ${m.mapReady}) tiles: ${m.tiles.map((t) => `${t.tileName}@${t.gridX},${t.gridY}r${t.rotation}`).join(' ')}`);
  console.log(`tokens: ${short(kinds(toks))}`);
  console.log(`OBJ: ${m.objectives.join(' | ')}`);
  for (const r of m.specialRules) console.log(`  RULE ${r.title}: ${r.description.replace(/\n/g, ' ').slice(0, 260)}`);
}
