#!/usr/bin/env node
// One-time (re-runnable) importer for the 5 additional Zombicide game
// lines' tile/token art, downloaded into a sibling `new_tiles/` folder
// (never modified by this script - read-only source). See
// `CLAUDE.md`/the approved plan for full context.
//
// Usage:
//   node scripts/import-tiles.mjs --dry-run   (read the report first)
//   node scripts/import-tiles.mjs             (copies files + writes data)
//
// This is a one-off tool tied to this one machine's folder layout
// (`../new_tiles` relative to the repo root), not a general utility - kept
// as a plain Node script (no new devDependency) since the repo has no
// tsx/ts-node.

import { readdirSync, statSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, openSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SOURCE_ROOT = path.resolve(REPO_ROOT, '..', 'new_tiles');
const DRY_RUN = process.argv.includes('--dry-run');

const PUBLIC_IMAGES = path.join(REPO_ROOT, 'public', 'images');
const GENERATED_DATA_PATH = path.join(REPO_ROOT, 'src', 'data', 'gameManifest.generated.ts');
const LOCALE_PATHS = {
  en: path.join(REPO_ROOT, 'src', 'locales', 'en.json'),
  es: path.join(REPO_ROOT, 'src', 'locales', 'es.json'),
  fr: path.join(REPO_ROOT, 'src', 'locales', 'fr.json'),
};

// ---------------------------------------------------------------------------
// Game/expansion definitions - hand-authored labels (mechanical slugs can't
// produce real English box names), but the *set* of expansions that
// actually ends up in the generated data is trimmed to only those with at
// least one imported tile or token (computed at the end of the run).
// ---------------------------------------------------------------------------
const GAME_SOURCE_FOLDER = {
  classic: 'Zombicide Classic',
  fantasy: 'Zombicide Fantasy',
  scifi: 'Zombicide Sci-Fi',
  aotd: 'Zombicide AOTD',
  western: 'Zombicide Western',
};

const GAME_DEFS = {
  classic: {
    label: 'Classic Zombicide',
    expansionOrder: ['base', 'prison-outbreak', 'toxic-city-mall', 'rue-morgue', 'angry-neighbors', 'extras'],
    expansionLabels: {
      base: 'Base Game',
      'prison-outbreak': 'Prison Outbreak',
      'toxic-city-mall': 'Toxic City Mall',
      'rue-morgue': 'Rue Morgue',
      'angry-neighbors': 'Angry Neighbors',
      extras: 'Extras',
    },
  },
  fantasy: {
    label: 'Fantasy Zombicide',
    expansionOrder: ['black-plague', 'wulfsburg', 'green-horde', 'friends-and-foes', 'no-rest-for-the-wicked', 'extras'],
    expansionLabels: {
      'black-plague': 'Black Plague',
      wulfsburg: 'Wulfsburg',
      'green-horde': 'Green Horde',
      'friends-and-foes': 'Friends & Foes',
      'no-rest-for-the-wicked': 'No Rest for the Wicked',
      extras: 'Extras',
    },
  },
  scifi: {
    label: 'SciFi Zombicide',
    expansionOrder: ['base', 'extras'],
    expansionLabels: { base: 'Base Game', extras: 'Extras' },
  },
  aotd: {
    label: 'Army of The Dead',
    expansionOrder: ['base'],
    expansionLabels: { base: 'Base Game' },
  },
  western: {
    label: 'Western Zombicide',
    expansionOrder: ['base'],
    expansionLabels: { base: 'Base Game' },
  },
};

// relDir -> expansionSlug, per game. relDir is POSIX-style, relative to the
// game's own source folder ('' = top level). Anything not listed falls back
// to defaultExpansion.
const GAME_RULES = {
  classic: {
    dirExpansion: {
      '0 Tiles/Zombicide Classic': 'base',
      '1 Zombicide': 'base',
      '2 Zombicide Components': 'base',
      '0 Tiles/Prison Outbreak': 'prison-outbreak',
      '2 Prison Outbreak': 'prison-outbreak',
      '0 Tiles/Toxic City Mall': 'toxic-city-mall',
      '3 Toxic City Mall': 'toxic-city-mall',
      '0 Tiles/Rue Morgue': 'rue-morgue',
      '4 Rue Morgue': 'rue-morgue',
      '0 Tiles/Angry Neighbors': 'angry-neighbors',
      '5 Angry Neighbors': 'angry-neighbors',
      Other: 'extras',
      '0 Info Box & Map Markers': 'extras',
    },
    defaultExpansion: 'extras', // the one stray top-level file
    normalizeTileId: (stem) => stem,
  },
  fantasy: {
    dirExpansion: {
      '3 Tiles/Black Plague 1-9': 'black-plague',
      '2 Black Plague Components': 'black-plague',
      '3 Tiles/Wulfsburg 10-11': 'wulfsburg',
      'Wulfsburg Components': 'wulfsburg',
      '3 Tiles/Green Horde 12-20': 'green-horde',
      'Green Horde Components': 'green-horde',
      '3 Tiles/Friends and Foes 21-25': 'friends-and-foes',
      'Friends and Foes Components': 'friends-and-foes',
      'No Rest for the Wicked Components': 'no-rest-for-the-wicked',
      '1 Info Box & Map Markers': 'extras',
    },
    defaultExpansion: 'extras',
    normalizeTileId: (stem) => stem,
  },
  scifi: {
    dirExpansion: {
      '1 Info Box & Map Markers': 'extras',
      '2 Invader Components': 'base',
    },
    defaultExpansion: 'base', // flat top-level tiles + base tokens
    normalizeTileId: (stem) => stem,
  },
  aotd: {
    dirExpansion: {},
    defaultExpansion: 'base',
    // AOTD reverses the letter/number order every other game uses
    // ("R3"/"V8" instead of "3R"/"8V") - flip it during import so every
    // game shares one <N><R|V> convention.
    normalizeTileId: (stem) => {
      const m = /^([RV])(\d+)$/.exec(stem);
      return m ? `${m[2]}${m[1]}` : stem;
    },
  },
  western: {
    dirExpansion: {},
    defaultExpansion: 'base',
    normalizeTileId: (stem) => stem,
  },
};

// A full histogram of every source file's pixel dimensions (verified this
// session) shows tokens/component art span a wide, near-continuous range
// (~50px up to ~579px on the long edge - cars, tents, helicopters, rubble,
// vaults are all much bigger than a plain chit) with a hard gap between
// 425px and 550px - and critically, *every* file with width exactly 550
// (212 of them) is real tile art, including 6 Western tiles (10R/10V/11R/
// 11V/12R/12V) that are a narrower 550x198 shape rather than the usual
// 550x550 square. So pixel size alone can no longer separate "real token"
// from "junk" once tokens are allowed to be this big - `width === 550` is
// the one dimension-based signal that's 100% reliable in this dataset;
// everything else is a token unless explicitly named below.
//
// Junk (auto-skip, not copied, not flagged) - verified by eye to be
// generic design-tool exports, not game art. The screenshot file is
// matched by a name-prefix regex rather than hardcoding its exact filename
// because it contains a narrow no-break space (U+202F) instead of a
// regular space, which is fragile to type/copy correctly.
const JUNK_SKIP = new Set(['western::::Group 63.png', 'western::::Vector.png', 'scifi::::Rectangle.png']);
const JUNK_NAME_PATTERNS = [/^Screenshot\s/i];

// Ambiguous (not copied, listed in the report for manual follow-up rather
// than guessed at) - breaks Western's tile-naming pattern and its shape
// (390x196) doesn't match anything else in the dataset.
const MANUAL_REVIEW_SKIP = new Set(['western::::61.png']);

const TARGET_LONG_EDGE_PX = { doors: 35, other: 35, objectives: 28, survivors: 35, zombies: 28 };
const CATEGORY_FOLDER = { doors: 'tokens', other: 'tokens', objectives: 'objectives', survivors: 'survivors', zombies: 'zombies' };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function pngSize(absPath) {
  const fd = openSync(absPath, 'r');
  const buf = Buffer.alloc(24);
  readSync(fd, buf, 0, 24, 0);
  closeSync(fd);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function classifyShape({ width }) {
  // See the JUNK_SKIP comment above for why width===550 alone (not a
  // width+height square check) is the reliable tile signal here - it
  // correctly includes Western's narrower 550x198 tiles.
  return width === 550 ? 'tile' : 'token';
}

function walk(dir, baseDir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(abs, baseDir, out);
    } else if (entry.isFile() && /\.png$/i.test(entry.name)) {
      const relDir = path.relative(baseDir, dir).split(path.sep).join('/');
      out.push({ abs, relDir, name: entry.name });
    }
  }
  return out;
}

function stripExt(name) {
  return name.replace(/\.png$/i, '');
}

// Splits a trailing "-N" dedup suffix off a filename stem, tolerant of the
// stray leading/trailing whitespace seen in a few real source files (e.g.
// "Spawn Orc Necromancer -1.png" / "Spawn Orc Necromancer .png" - the
// un-suffixed sibling has a trailing space before ".png"). Returns the
// bare stem unchanged (just trimmed) when there's no numeric suffix.
function splitDedupSuffix(stem) {
  const trimmed = stem.trim();
  const m = /^(.*?)-(\d+)$/.exec(trimmed);
  if (m && m[1].trim().length > 0) {
    return { base: m[1].trim(), suffixNum: Number(m[2]), hasSuffix: true };
  }
  return { base: trimmed, suffixNum: null, hasSuffix: false };
}

// "Abomination - Bowler Hat" -> "Abomination-Bowler-Hat"; "Door Blue Open"
// -> "Door-Blue-Open". Collapses " - " style separators first so they don't
// turn into double hyphens once plain whitespace is hyphenated too.
function finalizeId(base) {
  return base
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function md5File(absPath) {
  return createHash('md5').update(readFileSync(absPath)).digest('hex');
}

// Keyword classification is a heuristic and gets a handful of names wrong
// where a keyword like "wolf" matches both a real enemy (Zombie Wolfz) and
// an ally token (a Familiar) - fix known cases here by full id, same
// pattern as assetManifest.ts's existing TOKEN_SCALE_OVERRIDES, rather than
// trying to make the regex itself perfect.
const CATEGORY_OVERRIDES = {
  'fantasy-friends-and-foes-Familiar-Wolf': 'other',
};

function classifyCategory(finalId) {
  const n = finalId.toLowerCase();
  if (/door|gate|barbwire|barricade/.test(n)) return 'doors';
  if (/objective/.test(n)) return 'objectives';
  if (/\bclass\b/.test(n)) return 'survivors';
  if (
    /abomination|fatty|runner|walker|zombie|necromancer|\borc\b|wolf|silhouette|rotten|toxic|skinner|berserker|sleepers|\bbrute\b|\bseeker\b|crawley|crawler/.test(
      n,
    )
  ) {
    return 'zombies';
  }
  return 'other';
}

function computeScale(width, height, category) {
  const target = TARGET_LONG_EDGE_PX[category];
  const scale = target / Math.max(width, height);
  return Math.min(1, Math.max(0.05, Number(scale.toFixed(3))));
}

function displayLabel(localId) {
  return localId.replace(/-/g, ' ');
}

/**
 * Merges generated English `games` labels into a locale file's existing `games` object.
 * For `en`, the generated labels win; for other locales, any existing non-empty string
 * at the same key is preserved and missing keys fall back to the English label.
 */
export function mergeLocaleGames(existingGames, generatedGames, locale) {
  if (locale === 'en') {
    return Object.fromEntries(
      Object.entries(generatedGames).map(([id, entry]) => [
        id,
        entry.expansions
          ? { label: entry.label, expansions: { ...entry.expansions } }
          : { label: entry.label },
      ]),
    );
  }
  const existing = existingGames && typeof existingGames === 'object' ? existingGames : {};
  const result = {};
  for (const [id, genEntry] of Object.entries(generatedGames)) {
    const prev = existing[id] && typeof existing[id] === 'object' ? existing[id] : {};
    const label = typeof prev.label === 'string' && prev.label.length > 0 ? prev.label : genEntry.label;
    if (genEntry.expansions) {
      const prevExp = prev.expansions && typeof prev.expansions === 'object' ? prev.expansions : {};
      const expansions = {};
      for (const [expId, genExpLabel] of Object.entries(genEntry.expansions)) {
        expansions[expId] =
          typeof prevExp[expId] === 'string' && prevExp[expId].length > 0 ? prevExp[expId] : genExpLabel;
      }
      result[id] = { label, expansions };
    } else {
      result[id] = { label };
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Main pass: walk every game, classify, dedupe, build the generated arrays.
// ---------------------------------------------------------------------------

function main() {
const report = {
  perGame: {},
  junkSkipped: [],
  manualReview: [],
  dedupeClusters: [],
  hashMismatches: [],
  lowConfidenceCategory: [],
  idCollisions: [],
};

const generatedTiles = [];
const generatedTokens = [];
const tokenLocaleEntries = []; // { fullId, label }

for (const [game, sourceFolderName] of Object.entries(GAME_SOURCE_FOLDER)) {
  const rules = GAME_RULES[game];
  const gameRoot = path.join(SOURCE_ROOT, sourceFolderName);
  const files = walk(gameRoot, gameRoot);

  const perGameStats = { tiles: 0, tokens: 0, dedupedAway: 0, junk: 0, manualReview: 0 };

  // Tokens need per-(expansion) grouping before dedup, since two source
  // folders can feed the same expansionSlug (e.g. Classic's "1 Zombicide"
  // and "2 Zombicide Components" both map to 'base') - dedup is scoped per
  // *source folder*, matching every real duplicate cluster observed, so we
  // group by relDir here and resolve expansion per group afterward.
  const tokenFilesByRelDir = new Map();

  for (const file of files) {
    const junkKey = `${game}::${file.relDir}::${file.name}`;
    if (JUNK_SKIP.has(junkKey) || JUNK_NAME_PATTERNS.some((re) => re.test(file.name))) {
      report.junkSkipped.push(junkKey);
      perGameStats.junk++;
      continue;
    }
    if (MANUAL_REVIEW_SKIP.has(junkKey)) {
      const size = pngSize(file.abs);
      report.manualReview.push({ game, relDir: file.relDir, name: file.name, size });
      perGameStats.manualReview++;
      continue;
    }

    const size = pngSize(file.abs);
    const shape = classifyShape(size);
    const expansionId = rules.dirExpansion[file.relDir] ?? rules.defaultExpansion;

    if (shape === 'tile') {
      const stem = stripExt(file.name);
      const localId = rules.normalizeTileId(stem);
      const fullId = `${game}-${expansionId}-${localId}`;
      generatedTiles.push({ id: fullId, game, expansionId, abs: file.abs });
      perGameStats.tiles++;
      continue;
    }

    // token
    if (!tokenFilesByRelDir.has(file.relDir)) tokenFilesByRelDir.set(file.relDir, []);
    tokenFilesByRelDir.get(file.relDir).push({ ...file, expansionId });
  }

  for (const [relDir, folderFiles] of tokenFilesByRelDir) {
    const byBase = new Map();
    for (const f of folderFiles) {
      const stem = stripExt(f.name);
      const { base, suffixNum, hasSuffix } = splitDedupSuffix(stem);
      if (!byBase.has(base)) byBase.set(base, []);
      byBase.get(base).push({ ...f, suffixNum, hasSuffix });
    }

    for (const [base, group] of byBase) {
      let survivors;
      if (group.length === 1) {
        survivors = [{ abs: group[0].abs, localBase: base, expansionId: group[0].expansionId }];
      } else {
        const hashed = group.map((g) => ({ ...g, hash: md5File(g.abs) }));
        const uniqueHashes = new Set(hashed.map((h) => h.hash));
        if (uniqueHashes.size === 1) {
          const canonical = hashed.find((h) => !h.hasSuffix) ?? [...hashed].sort((a, b) => a.suffixNum - b.suffixNum)[0];
          survivors = [{ abs: canonical.abs, localBase: base, expansionId: canonical.expansionId }];
          report.dedupeClusters.push({ game, relDir, base, count: group.length, kept: canonical.name });
          perGameStats.dedupedAway += group.length - 1;
        } else {
          report.hashMismatches.push({ game, relDir, base, files: group.map((g) => g.name) });
          survivors = hashed.map((h) => ({
            abs: h.abs,
            localBase: h.hasSuffix ? `${base}-${h.suffixNum}` : base,
            expansionId: h.expansionId,
          }));
        }
      }

      for (const s of survivors) {
        const localId = finalizeId(s.localBase);
        const fullId = `${game}-${s.expansionId}-${localId}`;
        const category = CATEGORY_OVERRIDES[fullId] ?? classifyCategory(localId);
        if (category === 'other') {
          report.lowConfidenceCategory.push({ game, expansionId: s.expansionId, id: fullId });
        }
        const size = pngSize(s.abs);
        const scale = computeScale(size.width, size.height, category);
        generatedTokens.push({ id: fullId, game, expansionId: s.expansionId, category, scale, abs: s.abs });
        tokenLocaleEntries.push({ fullId, label: displayLabel(localId) });
        perGameStats.tokens++;
      }
    }
  }

  report.perGame[game] = perGameStats;
}

// Defensive collision check - shouldn't trigger given the source data
// observed this session, but two different source files landing on the same
// final id would silently overwrite one another on copy, so fail loudly
// instead.
function checkCollisions(list, label) {
  const seen = new Map();
  for (const item of list) {
    if (seen.has(item.id)) {
      report.idCollisions.push({ label, id: item.id, a: seen.get(item.id), b: item.abs });
    } else {
      seen.set(item.id, item.abs);
    }
  }
}
checkCollisions(generatedTiles, 'tile');
checkCollisions(generatedTokens, 'token');

if (report.idCollisions.length > 0) {
  console.error('FATAL: id collisions detected - aborting without writing anything:');
  for (const c of report.idCollisions) console.error(`  [${c.label}] ${c.id}: ${c.a}  <->  ${c.b}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Only keep expansions that actually ended up with >=1 tile or token.
// ---------------------------------------------------------------------------

const usedExpansionsByGame = new Map();
for (const t of [...generatedTiles, ...generatedTokens]) {
  if (!usedExpansionsByGame.has(t.game)) usedExpansionsByGame.set(t.game, new Set());
  usedExpansionsByGame.get(t.game).add(t.expansionId);
}

const games = Object.entries(GAME_DEFS).map(([id, def]) => {
  const used = usedExpansionsByGame.get(id) ?? new Set();
  return {
    id,
    label: def.label,
    expansions: def.expansionOrder.filter((e) => used.has(e)).map((e) => ({ id: e, label: def.expansionLabels[e] })),
  };
});

// ---------------------------------------------------------------------------
// Write outputs (skipped entirely under --dry-run)
// ---------------------------------------------------------------------------

if (!DRY_RUN) {
  for (const category of Object.values(CATEGORY_FOLDER)) {
    mkdirSync(path.join(PUBLIC_IMAGES, category), { recursive: true });
  }
  mkdirSync(path.join(PUBLIC_IMAGES, 'tiles'), { recursive: true });

  for (const tile of generatedTiles) {
    copyFileSync(tile.abs, path.join(PUBLIC_IMAGES, 'tiles', `${tile.id}.png`));
  }
  for (const token of generatedTokens) {
    const folder = CATEGORY_FOLDER[token.category];
    copyFileSync(token.abs, path.join(PUBLIC_IMAGES, folder, `${token.id}.png`));
  }

  const ts = `// AUTO-GENERATED by \`npm run import-tiles\` (scripts/import-tiles.mjs).
// Do not hand-edit - re-run the script instead. See the approved plan /
// CLAUDE.md for context on why this data is generated rather than
// hand-typed like assetManifest.ts's 2nd-edition data.

export type GameId = ${Object.keys(GAME_DEFS).map((id) => `'${id}'`).join(' | ')};

export interface GameExpansionTab {
  id: string;
  labelKey: string;
}

export interface GameDef {
  id: GameId;
  labelKey: string;
  expansions: GameExpansionTab[];
}

export const GAMES: GameDef[] = ${JSON.stringify(
    games.map((g) => ({
      id: g.id,
      labelKey: `games.${g.id}.label`,
      expansions: g.expansions.map((e) => ({ id: e.id, labelKey: `games.${g.id}.expansions.${e.id}` })),
    })),
    null,
    2,
  )};

export interface GeneratedTile {
  id: string;
  game: GameId;
  expansionId: string;
}

export const GENERATED_TILES: GeneratedTile[] = ${JSON.stringify(
    generatedTiles.map((t) => ({ id: t.id, game: t.game, expansionId: t.expansionId })),
    null,
    2,
  )};

export type TokenCategoryId = 'doors' | 'other' | 'objectives' | 'survivors' | 'zombies';

export interface GeneratedToken {
  id: string;
  game: GameId;
  expansionId: string;
  category: TokenCategoryId;
  scale: number;
}

export const GENERATED_TOKENS: GeneratedToken[] = ${JSON.stringify(
    generatedTokens.map((t) => ({ id: t.id, game: t.game, expansionId: t.expansionId, category: t.category, scale: t.scale })),
    null,
    2,
  )};
`;
  writeFileSync(GENERATED_DATA_PATH, ts);

  const generatedGames = Object.fromEntries(
    games.map((g) => [
      g.id,
      g.expansions.length > 0
        ? { label: g.label, expansions: Object.fromEntries(g.expansions.map((e) => [e.id, e.label])) }
        : { label: g.label },
    ]),
  );
  // zombicide2e's tab reuses the existing (unaffected) UI/data - it just
  // needs a label for the new game-tab row.
  generatedGames.zombicide2e = { label: 'Modern Zombicide' };

  for (const [locale, localePath] of Object.entries(LOCALE_PATHS)) {
    const data = JSON.parse(readFileSync(localePath, 'utf8'));
    data.games = mergeLocaleGames(data.games, generatedGames, locale);
    for (const { fullId, label } of tokenLocaleEntries) {
      data.tokens.names[fullId] = label;
    }
    writeFileSync(localePath, JSON.stringify(data, null, 2) + '\n');
  }
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

console.log(`\n=== Import ${DRY_RUN ? '(DRY RUN)' : ''} ===\n`);
for (const [game, stats] of Object.entries(report.perGame)) {
  console.log(
    `${game}: ${stats.tiles} tiles, ${stats.tokens} tokens (${stats.dedupedAway} deduped away, ${stats.junk} junk skipped, ${stats.manualReview} flagged for manual review)`,
  );
}

console.log(`\nDedupe clusters collapsed: ${report.dedupeClusters.length}`);
for (const c of report.dedupeClusters.slice(0, 10)) {
  console.log(`  [${c.game}/${c.relDir}] "${c.base}" x${c.count} -> kept ${c.kept}`);
}
if (report.dedupeClusters.length > 10) console.log(`  ... and ${report.dedupeClusters.length - 10} more`);

console.log(`\nJunk skipped: ${report.junkSkipped.length}`);
for (const j of report.junkSkipped) console.log(`  ${j}`);

console.log(`\nFlagged for manual review: ${report.manualReview.length}`);
for (const m of report.manualReview) console.log(`  [${m.game}] ${m.relDir ? m.relDir + '/' : ''}${m.name} (${m.size.width}x${m.size.height})`);

console.log(`\nHash-mismatch-despite-suffix-pattern (kept distinct, review recommended): ${report.hashMismatches.length}`);
for (const h of report.hashMismatches) console.log(`  [${h.game}/${h.relDir}] "${h.base}": ${h.files.join(', ')}`);

console.log(`\nLow-confidence category ('other' bucket): ${report.lowConfidenceCategory.length}`);
for (const l of report.lowConfidenceCategory.slice(0, 30)) console.log(`  [${l.game}/${l.expansionId}] ${l.id}`);
if (report.lowConfidenceCategory.length > 30) console.log(`  ... and ${report.lowConfidenceCategory.length - 30} more`);

console.log(`\n${DRY_RUN ? 'Dry run complete - no files were written.' : 'Import complete.'}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
