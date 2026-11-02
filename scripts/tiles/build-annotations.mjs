// Build src/data/tileAnnotations.generated.ts from scripts/tiles/{proposals,reviews}.
//   node scripts/tiles/build-annotations.mjs                    approved faces only (default)
//   node scripts/tiles/build-annotations.mjs --include-proposed also unapproved faces (testing only, do not commit)
//   node scripts/tiles/build-annotations.mjs --check            validate everything, write nothing
//   node scripts/tiles/build-annotations.mjs --out <file>       write somewhere else
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAnnotations, renderGenerated } from '../../src/data/tileAnnotations/build.ts';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const includeProposed = args.includes('--include-proposed');
const check = args.includes('--check');
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : join(here, '../../src/data/tileAnnotations.generated.ts');

function readDir(dir) {
  const res = {};
  if (!existsSync(dir)) return res;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    try {
      res[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    } catch (e) {
      console.error(`${f}: not valid JSON (${e.message})`);
      process.exit(1);
    }
  }
  return res;
}

const proposals = readDir(join(here, 'proposals'));
const reviews = readDir(join(here, 'reviews'));
// With --check every face is validated regardless of its status.
const r = buildAnnotations(proposals, reviews, { includeProposed: includeProposed || check });
for (const { face, issue } of r.errors) console.error(`ERROR   ${face}${issue.item ? ` [${issue.item}]` : ''}: ${issue.message}`);
if (check || args.includes('--warnings')) {
  for (const { face, issue } of r.warnings) console.warn(`warning ${face}${issue.item ? ` [${issue.item}]` : ''}: ${issue.message}`);
}
const included = Object.keys(r.faces).length;
console.log(`${included} face(s) valid, ${r.skipped.length} skipped, ${r.errors.length} error(s), ${r.warnings.length} warning(s)`);
if (r.errors.length) process.exit(1);
if (!check) {
  writeFileSync(out, renderGenerated(r.faces, includeProposed));
  console.log(`wrote ${out} (${included} face(s)${includeProposed ? ', including unapproved' : ', approved only'})`);
}
