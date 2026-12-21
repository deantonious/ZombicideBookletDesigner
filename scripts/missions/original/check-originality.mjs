// Compares the original missions with every mission of an older library build, including the archived ones. Local only:
// the older build lives in the git-ignored archive/.
//   node scripts/missions/original/check-originality.mjs [path/to/missionLibrary.generated.ts]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardKeys, sharedRuns, RUN } from './originality.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const load = (f) => {
  const s = fs.readFileSync(f, 'utf8');
  return JSON.parse(s.slice(s.indexOf('= [') + 2, s.lastIndexOf('];') + 1));
};
const old = load(process.argv[2] ?? path.join(ROOT, 'archive', 'kristovm', 'baseline-missionLibrary.generated.ts'));
const mine = load(path.join(ROOT, 'src', 'data', 'missionLibrary.generated.ts')).filter((m) => m.source === 'original');

const problems = sharedRuns(mine, old).map((s) => `shared text ${s}`);
const titles = new Map(old.map((m) => [m.title.toLowerCase(), m.id]));
for (const m of mine) if (titles.has(m.title.toLowerCase())) problems.push(`title of ${m.id} = ${titles.get(m.title.toLowerCase())}`);
const boards = new Map();
for (const m of old) for (const keys of boardKeys(m)) boards.set(keys[0], m.id);
for (const m of mine) for (const keys of boardKeys(m)) for (const k of keys) if (boards.has(k)) problems.push(`board of ${m.id} = ${boards.get(k)}`);

console.log(`${mine.length} original missions against ${old.length} older ones (runs of ${RUN} words): ${problems.length} problem(s)`);
for (const p of problems) console.log(`  ${p}`);
if (problems.length) process.exitCode = 1;
