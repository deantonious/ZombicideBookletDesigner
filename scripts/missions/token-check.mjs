#!/usr/bin/env node
// Lists map-ready missions that break the token invariants the library test asserts (see src/data/missionLibrary.tokens.test.ts):
// start zone + spawn present; every coloured objective named in the objective text has a token of that colour.
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { MISSION_LIBRARY } = await import(pathToFileURL(path.join(HERE, '..', '..', 'src', 'data', 'missionLibrary.generated.ts')).href);
for (const m of MISSION_LIBRARY) {
  if (!m.mapReady) continue;
  const toks = [...(m.tokens ?? []), ...(m.extraMaps ?? []).flatMap((e) => e.tokens ?? [])];
  const has = (p) => toks.some((t) => t.tokenName.startsWith(p));
  const miss = [];
  if (!has('Survivor Starting Zone')) miss.push('start');
  if (!toks.some((t) => /^Spawn-(Red|Green|Blue)/.test(t.tokenName))) miss.push('spawn');
  const text = m.objectives.join(' ');
  for (const c of ['Red', 'Green', 'Blue']) if (new RegExp(`\\b${c}\\s+Objective`, 'i').test(text) && !has(`Objective-${c}`)) miss.push(`obj-${c}`);
  if (miss.length) console.log(m.id, miss.join(','));
}
