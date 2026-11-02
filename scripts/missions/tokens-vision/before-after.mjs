#!/usr/bin/env node
// Prints the per-mission before/after token table (markdown) used in README.md.
//   node scripts/missions/tokens-vision/before-after.mjs <before.tsv>
// <before.tsv> = `node scripts/missions/token-brief.mjs --table` run on the library BEFORE the vision pass (git stash / old commit).
// The "after" column is the current generated library.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const parse = (s) =>
  new Map(
    s
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const [id, ready, n, kinds] = l.split('\t');
        return [id, { ready, n: Number(n), kinds: kinds ?? '' }];
      }),
  );
const before = parse(fs.readFileSync(process.argv[2], 'utf8'));
const after = parse(execFileSync('node', [path.join(HERE, '..', 'token-brief.mjs'), '--table'], { encoding: 'utf8' }));
const rows = ['| mission | map-ready before -> after | tokens before | tokens after | by kind after |', '|---|---|---|---|---|'];
for (const [id, a] of after) {
  const b = before.get(id);
  if (!b) continue;
  const changed = b.n !== a.n || b.ready !== a.ready;
  rows.push(`| ${id}${changed ? '' : ' (unchanged)'} | ${b.ready} -> ${a.ready} | ${b.n} | ${a.n} | ${a.kinds || '-'} |`);
}
console.log(rows.join('\n'));
