#!/usr/bin/env node
// Builds src/data/missionLibrary.generated.ts from scripts/missions/raw/*.json
// (+ overrides.json), and writes scripts/missions/review.md.
//
//   npm run missions:build
//
// Pure Node, no dependencies. See scripts/missions/README.md ("Library build").

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyMissionReviews } from '../../src/data/missionReview/merge.ts';
import { tokenHalfExtents } from './token-footprint.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = path.join(HERE, 'raw');
const OUT_TS = path.join(HERE, '..', '..', 'src', 'data', 'missionLibrary.generated.ts');
const OUT_REVIEW = path.join(HERE, 'review.md');
const OVERRIDES = JSON.parse(fs.readFileSync(path.join(HERE, 'overrides.json'), 'utf8'));
// shortened.json: hand-condensed intro / objectives / specialRules per id so the text fits one booklet page (raw/*.json stays verbatim).
const SHORTENED_FILE = path.join(HERE, 'shortened.json');
const SHORTENED = fs.existsSync(SHORTENED_FILE) ? JSON.parse(fs.readFileSync(SHORTENED_FILE, 'utf8')) : {};
// text-review.json: full-replacement text corrections found by comparing each mission with its source sheet (applied last).
const TEXT_REVIEW_FILE = path.join(HERE, 'text-review.json');
const TEXT_REVIEW = fs.existsSync(TEXT_REVIEW_FILE) ? JSON.parse(fs.readFileSync(TEXT_REVIEW_FILE, 'utf8')) : {};

// ---------------------------------------------------------------------------
// Tile catalog (mirrors src/data/assetManifest.ts: TILE_NAMES + tileExpansion)
// ---------------------------------------------------------------------------
const TILE_NAMES = new Set();
for (let i = 1; i <= 35; i++) {
  TILE_NAMES.add(`${i}R`);
  TILE_NAMES.add(`${i}V`);
}
for (let i = 1; i <= 4; i++) {
  TILE_NAMES.add(`${i}SR`);
  TILE_NAMES.add(`${i}SV`);
}
// Squid Game expansion: only the faces with shipped art (see assetManifest.ts).
for (const n of ['36V', '37R', '37V', '38V', '39R']) TILE_NAMES.add(n);
// Zombicide 1st edition ("Classic") tiles: the generated catalog (src/data/gameManifest.generated.ts, written by
// scripts/import-tiles.mjs) lists them as `classic-<expansion>-<code>`; read it as text (this script cannot import TS).
const CLASSIC_TILE_EXP = new Map(); // tile id -> 'classic-<expansion>' (the material id)
const CLASSIC_CODE_TILE = new Map(); // printed code ('2B') -> tile id; codes are unique across the five boxes
{
  const manifest = fs.readFileSync(path.join(HERE, '..', '..', 'src', 'data', 'gameManifest.generated.ts'), 'utf8');
  for (const m of manifest.matchAll(/"id":\s*"(classic-([a-z-]+)-(\d+[A-Z]))",\s*"game":\s*"classic",\s*"expansionId":\s*"([^"]+)"/g)) {
    const [, id, expFromId, code, exp] = m;
    if (exp !== expFromId) throw new Error(`classic tile ${id}: expansionId ${exp} does not match the id`);
    TILE_NAMES.add(id);
    CLASSIC_TILE_EXP.set(id, `classic-${exp}`);
    if (CLASSIC_CODE_TILE.has(code)) throw new Error(`classic tile code ${code} is ambiguous (${CLASSIC_CODE_TILE.get(code)} / ${id})`);
    CLASSIC_CODE_TILE.set(code, id);
  }
}
const CLASSIC_MIN_CONFIDENCE = 0.6;
const CLASSIC_EXPANSIONS = ['classic-base', 'classic-prison-outbreak', 'classic-toxic-city-mall', 'classic-rue-morgue', 'classic-angry-neighbors'];
/** The printed "Material needed" box names (meta.json required_boxes) -> material ids, used only when a mission lists no tiles. */
const CLASSIC_BOX_MATERIAL = {
  'Zombicide': 'classic-base',
  'Prison Outbreak': 'classic-prison-outbreak',
  'Toxic City Mall': 'classic-toxic-city-mall',
  'Rue Morgue': 'classic-rue-morgue',
  'Angry Neighbors': 'classic-angry-neighbors',
};
/**
 * Classic physical tiles (derived from the 152 printed "Tiles needed" lists, see mission-generator.md): the Zombicide box has
 * nine double-sided boards - the faces that never share a mission are 1B/3B, 1C/3C, 2B/6B, 2C/6C, 4B/5B, 4C/5C, 4D/5D, 4E/5E and
 * 5F/7B (A1 prints 1B and 1C together, so letters are NOT faces of one board). Rue Morgue and Angry Neighbors are double-sided
 * by number (nR/nV like 2E). Prison Outbreak (1P-18P) and Toxic City Mall (1M-8M) are single-sided: every code is its own tile.
 */
const CLASSIC_BASE_FACE_PAIRS = [['1B', '3B'], ['1C', '3C'], ['2B', '6B'], ['2C', '6C'], ['4B', '5B'], ['4C', '5C'], ['4D', '5D'], ['4E', '5E'], ['5F', '7B']];
const CLASSIC_PHYSICAL = new Map();
for (const [a, b] of CLASSIC_BASE_FACE_PAIRS) for (const code of [a, b]) CLASSIC_PHYSICAL.set(`classic-base-${code}`, `classic-base:${a}|${b}`);
function tileExpansion(tileName) {
  if (CLASSIC_TILE_EXP.has(tileName)) return CLASSIC_TILE_EXP.get(tileName);
  const match = /^(\d+)(S?)[RV]$/.exec(tileName);
  if (!match) return 'base';
  if (match[2] === 'S') return 'cbe2';
  const n = Number(match[1]);
  if (n <= 9) return 'base';
  if (n <= 15) return 'zc';
  if (n <= 21) return 'fh';
  if (n <= 28) return 'rio';
  if (n <= 35) return 'pariz';
  return 'sg';
}
const EXPANSION_ORDER = ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2', 'sg', ...CLASSIC_EXPANSIONS];
/** The physical board a tile face belongs to (two faces of one board cannot both be on a map). */
function physicalTile(name) {
  if (CLASSIC_PHYSICAL.has(name)) return CLASSIC_PHYSICAL.get(name);
  const rv = /^(classic-(?:rue-morgue|angry-neighbors)-\d+)[RV]$/.exec(name);
  if (rv) return rv[1];
  if (CLASSIC_TILE_EXP.has(name)) return name;
  return name.replace(/[RV]$/, '');
}

/** Expansion ids implied by the PDF's free-text "Material needed" lines. */
function expansionsFromMaterials(materials) {
  const out = new Set();
  for (const m of materials ?? []) {
    const s = String(m).toLowerCase();
    if (/2nd|2e\b|2e /.test(s)) out.add('base');
    if (/fort hendrix/.test(s)) out.add('fh');
    if (/washington/.test(s)) out.add('zc');
    if (/rio z/.test(s)) out.add('rio');
    if (/pariz/.test(s)) out.add('pariz');
    if (/squid game/.test(s)) out.add('sg');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const readRaw = (id) => JSON.parse(fs.readFileSync(path.join(RAW, `${id}.json`), 'utf8'));
const r2 = (n) => Math.round(n * 100) / 100;

const reviewNotes = []; // { id, kind, text }
const note = (id, kind, text) => reviewNotes.push({ id, kind, text });
const fixLog = []; // text-cleanup report: { id, field, from, to }

/** Words whose "ti"/"ft"/"ll" ligature was lost and replaced by a right quote. */
const LIGATURE_FIXES = [
  [/\bA’er\b/g, 'After'],
  [/\bEdi’on\b/g, 'Edition'],
  [/\bObjec’ves\b/g, 'Objectives'],
  [/\bObjec’ve\b/g, 'Objective'],
  [/\bobjec’ves\b/g, 'objectives'],
  [/\bobjec’ve\b/g, 'objective'],
  [/\bs’ll\b/g, 'still'],
  [/\bsepara’ng\b/g, 'separating'],
  [/\bcollec’ng\b/g, 'collecting'],
];

let cosmeticFixes = 0;
function cleanText(id, field, text) {
  if (typeof text !== 'string') return text;
  let s = text.replace(/\r\n?/g, '\n');
  const raw = s;
  for (const [from, to] of OVERRIDES[id]?.textFixes ?? []) s = s.split(from).join(to);
  // Control characters are bullet glyphs of the PDF font (U+0007); map legend labels leaked into rules.
  s = s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  s = s
    .split('\n')
    .filter((l) => !/^(Survivor Starting Zone|(?:SECTOR|Sector) [A-D](?: (?:SECTOR|Sector) [A-D])*)$/.test(l.trim()))
    .join('\n');
  // U+FFFD between letters is a lost apostrophe; anywhere else it is dropped.
  s = s.replace(/(\p{L})\uFFFD(\p{L})/gu, '$1’$2').replace(/\uFFFD/g, '');
  for (const [re, to] of LIGATURE_FIXES) s = s.replace(re, to);
  const significant = s !== raw;
  // Cosmetic: straight apostrophes between letters -> typographic, "Hush !" -> "Hush!", whitespace.
  const before = s;
  s = s.replace(/(\p{L})'(\p{L})/gu, '$1’$2');
  s = s.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ');
  s = s.replace(/[ \t]+([!?])/g, '$1');
  s = s.trim();
  if (s !== before.trim()) cosmeticFixes++;
  if (significant) fixLog.push({ id, field, from: raw.trim(), to: s });
  return s;
}

const capitalise = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Tidy a transcribed objective line (fan-made sources: "leave..", lower-case starts). */
function tidyObjective(s) {
  let t = s.replace(/(?<!\.)\.\.(?!\.)/g, '.').trim();
  return capitalise(t);
}

function tidyRuleTitle(s) {
  // withTerminalPeriod() re-adds the period at render time, so store it without.
  return s.replace(/(?<!\.)\.$/, '').trim();
}

function titleCaseCaps(s) {
  return s.replace(/\b[A-ZÀ-Ý]{2,}\b/g, (w) => w[0] + w.slice(1).toLowerCase());
}

function cleanAuthor(credits) {
  if (!credits || credits.length === 0) return undefined;
  let s = credits.join(' ').trim();
  s = s.replace(/^(Design and Development:|By)\s*/i, '').replace(/\.$/, '');
  return titleCaseCaps(s);
}

// ---------------------------------------------------------------------------
// Tiles
// ---------------------------------------------------------------------------
/** Toxic City Mall tiles are printed "1M".."8M" on 2nd-edition-box missions (dd-04); the catalog names them classic-toxic-city-mall-<n>M. */
const aliasTileName = (n) => (/^[1-8]M$/.test(n) ? `classic-toxic-city-mall-${n}` : n);
function normaliseBoard(rawTiles) {
  if (rawTiles.length === 0) return [];
  const minX = Math.min(...rawTiles.map((t) => t.gridX));
  const minY = Math.min(...rawTiles.map((t) => t.gridY));
  return rawTiles.map((t) => ({ ...t, gridX: t.gridX - minX, gridY: t.gridY - minY }));
}

/** raw tile list (main board + extra boards) -> { tiles, dropped, boards } */
function layoutTiles(raw) {
  const boardsRaw = [raw.tiles ?? [], ...(raw.extraBoards ?? []).map((b) => b.tiles ?? [])].filter((b) => b.length);
  const out = [];
  const boards = [];
  let offset = 0;
  for (const b of boardsRaw) {
    const nb = normaliseBoard(b);
    const width = Math.max(...nb.map((t) => t.gridX)) + 1;
    const list = nb.map((t) => ({
      tileName: aliasTileName(t.tileName),
      gridX: t.gridX + offset,
      gridY: t.gridY,
      rotation: t.rotation,
      confidence: t.confidence,
      faceMismatch: !!t.faceMismatch,
      unknown: !!t.unknownTile,
    }));
    boards.push(list);
    out.push(...list);
    offset += Math.ceil(width) + 1;
  }
  return { tiles: out, boards };
}

function isKnown(t) {
  return TILE_NAMES.has(t.tileName) && !t.unknown && [0, 90, 180, 270].includes(t.rotation);
}

// ---------------------------------------------------------------------------
// Difficulty / tags
// ---------------------------------------------------------------------------
function adrenalineLevel(raw) {
  const hay = [raw.intro, ...(raw.specialRules ?? []).flatMap((r) => [r.title, r.description])].join('\n');
  const m =
    /\b(blue|yellow|orange|red)\b[^.\n]{0,25}adrenaline|adrenaline[^.\n]{0,25}\b(blue|yellow|orange|red)\b/i.exec(hay);
  const level = m && (m[1] || m[2]);
  return level ? level.toLowerCase() : null;
}

function mapDifficulty(raw) {
  const label = (raw.difficultyLabel ?? '').trim();
  switch (label.toLowerCase()) {
    case 'easy':
      return { difficulty: 'easy', label };
    case 'medium':
      return { difficulty: 'medium', label };
    case 'hard':
    case 'very hard':
    case 'nightmare':
      return { difficulty: 'hard', label };
  }
  const lvl = adrenalineLevel(raw);
  if (lvl) {
    return {
      difficulty: lvl === 'red' ? 'hard' : lvl === 'orange' ? 'medium' : 'easy',
      label: `${capitalise(lvl)} level`,
    };
  }
  return { difficulty: 'medium', label: label || 'Medium' };
}

const SEASONS = [
  ['christmas', /\b(santa|christmas|xmas|claus|hellpers|reindeer)\b/i],
  ['easter', /\b(easter|ostara|bunny|bunnies|bunnylympics|egg hunt)\b/i],
  ['halloween', /\b(halloween|haunted|trick or treat|pumpkin)\b/i],
  ['thanksgiving', /\b(thanksgiving|turkey)\b/i],
  ['new-year', /\b(sylvester|new year)\b/i],
  ['valentine', /\b(valentine)\b/i],
];

function autoTags(m, raw) {
  const tags = new Set();
  const title = m.title;
  const hay = `${title}\n${m.intro}`;
  if (/origin story/i.test(title)) tags.add('origin-story');
  if (m.survivors && m.survivors.max <= 1) tags.add('solo');
  if (m.survivors && m.survivors.max === 2) tags.add('duo');
  for (const [tag, re] of SEASONS) {
    // Title first; intro only as a weaker signal.
    if (re.test(title) || re.test(m.intro)) {
      tags.add(tag);
      tags.add('seasonal');
    }
  }
  if (m.source === 'kvmgn') tags.add('gaming-night');
  if (m.source === 'classic') tags.add('classic');
  if ((raw.extraBoards ?? []).length > 0) tags.add('multi-board');
  if (m.durationMin >= 120) tags.add('long');
  if (m.durationMax <= 30) tags.add('short');
  void hay;
  return [...tags].sort();
}

function autoArc(m) {
  let x;
  if ((x = /^A New Dawn\s*[–-]\s*Part\s+([IVX]+)/i.exec(m.title))) {
    const roman = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
    return { id: 'a-new-dawn', part: roman[x[1].toUpperCase()] };
  }
  if (m.source === 'kvmgn') {
    const mm = /^KvmGN(\d)-(\d)/.exec(m.code);
    if (mm) return { id: mm[1] === '2' ? 'kvmgn-on-the-road' : 'kvmgn-switch-city', part: Number(mm[2]) };
  }
  // Classic missions whose pages print "Part N of M" (Bob's Campaign) / "A Taxi Saga - Part N". The other `is_campaign` Classic
  // missions (Gaming Nights, Arson, Boomtown, ...) are stand-alone pages, so they stay single missions.
  const CLASSIC_ARCS = {
    'classic-a42': ['classic-bobs-campaign', 1],
    'classic-a43': ['classic-bobs-campaign', 2],
    'classic-a44': ['classic-bobs-campaign', 3],
    'classic-a49': ['classic-taxi-saga', 1],
    'classic-a50': ['classic-taxi-saga', 2],
    'classic-a51': ['classic-taxi-saga', 3],
  };
  if (CLASSIC_ARCS[m.id]) return { id: CLASSIC_ARCS[m.id][0], part: CLASSIC_ARCS[m.id][1] };
  if (m.id === 'kvm-11') return { id: 'kvm-haunted-house', part: 1 };
  if (m.id === 'kvm-19') return { id: 'kvm-haunted-house', part: 2 };
  return undefined;
}

// ---------------------------------------------------------------------------
// Raw record -> LibraryMission
// ---------------------------------------------------------------------------
function build(raw, { id, source, code, tilesOverride, authorDefault, title }) {
  const warnings = [];
  const { difficulty, label } = mapDifficulty(raw);

  let durationMin = raw.durationMin;
  let durationMax = raw.durationMax;
  if (!(durationMin > 0) || !(durationMax > 0)) {
    durationMin = 60;
    durationMax = 60;
    warnings.push('duration missing in source - defaulted to 60/60');
    note(id, 'warning', 'duration missing in source - defaulted to 60/60 min');
  }

  // --- objectives -----------------------------------------------------------
  let objectives = [];
  const rawObjs = (raw.objectives ?? []).map((o) => tidyObjective(cleanText(id, 'objective', o))).filter(Boolean);
  for (let i = 0; i < rawObjs.length; i++) {
    const o = rawObjs[i];
    // Stage marker on its own line ("AND ONLY THEN:") belongs with the next objective.
    if (/^and only then:?$/i.test(o) && i + 1 < rawObjs.length) {
      objectives.push(`Only then: ${rawObjs[i + 1]}`);
      i++;
    } else objectives.push(o);
  }
  let ordered = !!raw.objectivesOrdered;
  if ((raw.objectivesNotes ?? []).some((n) => /^then$/i.test(String(n).trim()))) ordered = true;
  for (const n of raw.objectivesNotes ?? []) {
    if (!/^then$/i.test(String(n).trim())) note(id, 'info', `objectivesNotes entry not mapped: "${n}"`);
  }

  const specialRules = (raw.specialRules ?? [])
    .map((r) => ({
      title: tidyRuleTitle(cleanText(id, 'rule title', r.title ?? '')),
      description: cleanText(id, 'rule description', r.description ?? ''),
    }))
    .filter((r) => r.title || r.description);

  const m = {
    id,
    source,
    code,
    title: cleanText(id, 'title', title ?? raw.title),
    difficulty,
    difficultyLabel: label,
    survivors: raw.survivors ? { min: raw.survivors.min, max: raw.survivors.max } : null,
    durationMin,
    durationMax,
    materials: [],
    intro: cleanText(id, 'intro', raw.intro ?? ''),
    objectives,
    objectivesOrdered: ordered,
    specialRules,
    tiles: [],
    mapReady: false,
    tags: [],
  };
  const names = (raw.survivorNames ?? []).map((s) => s.trim()).filter(Boolean);
  if (names.length) m.survivorNames = names;
  const author = authorDefault ?? cleanAuthor(raw.credits);
  if (author) m.author = author;

  // --- tiles ----------------------------------------------------------------
  const lay = tilesOverride ?? layoutTiles(raw);
  const known = [];
  const dropped = [];
  for (const t of lay.tiles) (isKnown(t) ? known : dropped).push(t);
  m.tiles = known.map((t) => ({
    tileName: t.tileName,
    gridX: t.gridX,
    gridY: t.gridY,
    rotation: t.rotation,
    confidence: r2(t.confidence ?? 0),
  }));

  const problems = [];
  if (lay.tiles.length === 0) problems.push('no tile layout in the source');
  if (dropped.length) problems.push(`tiles not in the catalog (dropped): ${dropped.map((t) => t.tileName).join(', ')}`);
  // Classic confidences are raw tile-art correlation scores (classic-map.py): wrong faces score <= ~0.4, right ones >= ~0.8.
  // A hand-verified Classic map (raw.verifiedMap, classic-manual.json) is exempt from the floor, the printed-list equality and the list-required checks:
  // its tiles were read from the page picture + the printed tile diagram by a human (the physical-tile / shared-cell rules still apply).
  const verified = source === 'classic' && !!raw.verifiedMap;
  const minConf = verified ? 0 : source === 'classic' ? CLASSIC_MIN_CONFIDENCE : 0.5;
  const low = known.filter((t) => r2(t.confidence ?? 0) < minConf);
  if (low.length) problems.push(`low-confidence tiles (<${minConf}): ${low.map((t) => `${t.tileName}@${r2(t.confidence)}`).join(', ')}`);
  const faced = known.filter((t) => t.faceMismatch);
  if (faced.length) problems.push(`R/V face mismatch: ${faced.map((t) => t.tileName).join(', ')}`);
  for (const [bi, board] of lay.boards.entries()) {
    const seen = new Set();
    for (const t of board) {
      const p = physicalTile(t.tileName);
      if (seen.has(p)) {
        // a Classic tile printed "(x2)" in "Tiles needed" really is used twice (the second copy comes from another box)
        const copies = raw.tilesCounts?.[t.tileName.replace(/^classic-.*?-(\d+[A-Z])$/, '$1')] ?? 1;
        if (!(CLASSIC_TILE_EXP.has(t.tileName) && copies >= 2 && board.filter((u) => u.tileName === t.tileName).length <= copies && !board.some((u) => u.tileName !== t.tileName && physicalTile(u.tileName) === p))) {
          problems.push(`board ${bi + 1} uses physical tile ${p} twice`);
          break;
        }
      }
      seen.add(p);
    }
  }
  if (lay.boards.length > 1) {
    const all = new Map();
    for (const t of lay.tiles) {
      const p = physicalTile(t.tileName);
      all.set(p, (all.get(p) ?? 0) + 1);
    }
    const reused = [...all].filter(([, n]) => n > 1).map(([p]) => p);
    if (reused.length) problems.push(`multi-board mission reuses tile number(s) ${reused.join(', ')} (boards must be played sequentially)`);
  }
  if (source === 'classic' && !verified && !(raw.tilesNeeded ?? []).length) problems.push('no printed "Tiles needed" list to verify the map against');
  if (!tilesOverride && !verified && Array.isArray(raw.tilesNeeded) && raw.tilesNeeded.length) {
    const have = new Set(lay.tiles.map((t) => t.tileName));
    const need = new Set(source === 'classic' ? raw.tilesNeeded.map((c) => CLASSIC_CODE_TILE.get(c) ?? c) : raw.tilesNeeded.map(aliasTileName));
    if (have.size !== need.size || [...have].some((n) => !need.has(n)))
      problems.push(`tile list (${[...have].sort().join(',')}) differs from the PDF's "Tiles needed" (${[...need].sort().join(',')})`);
  }
  const cells = new Set();
  for (const t of known) {
    const k = `${t.gridX},${t.gridY}`;
    if (cells.has(k)) {
      problems.push(`two tiles share cell ${k}`);
      break;
    }
    cells.add(k);
  }
  m.mapReady = problems.length === 0;
  for (const p of problems) note(id, 'unmapped', p);

  // --- materials ------------------------------------------------------------
  const mats = new Set(known.map((t) => tileExpansion(t.tileName)));
  if (source === 'classic') {
    // Classic: the printed tile list decides the boxes (also for text-only missions whose tiles could not be placed);
    // the "Material needed" box names are the fallback when no list is printed.
    for (const c of raw.tilesNeeded ?? []) if (CLASSIC_CODE_TILE.has(c)) mats.add(tileExpansion(CLASSIC_CODE_TILE.get(c)));
    if (mats.size === 0) for (const b of raw.requiredBoxes ?? []) if (CLASSIC_BOX_MATERIAL[b]) mats.add(CLASSIC_BOX_MATERIAL[b]);
    if (mats.size === 0) mats.add('classic-base');
  } else {
    for (const e of expansionsFromMaterials(raw.materials)) mats.add(e);
    if (mats.size === 0) mats.add('base');
  }
  m.materials = EXPANSION_ORDER.filter((e) => mats.has(e));

  return { m, raw, warnings };
}

// ---------------------------------------------------------------------------
// Cross-check kvm-NN against fanmade-NN (same mission, independent tile read)
// ---------------------------------------------------------------------------
function crossCheck(id, rawKvm, rawFan) {
  const a = layoutTiles(rawKvm);
  const b = layoutTiles(rawFan);
  const A = a.tiles.filter(isKnown);
  const B = b.tiles.filter(isKnown);
  const key = (t) => t.tileName;
  const mapA = new Map(A.map((t) => [key(t), t]));
  const mapB = new Map(B.map((t) => [key(t), t]));
  if (A.length === 0) return a;
  const sameNames = mapA.size === mapB.size && [...mapA.keys()].every((k) => mapB.has(k));
  const mean = (l) => (l.length ? l.reduce((s, t) => s + (t.confidence ?? 0), 0) / l.length : 0);
  const fmt = (t) => `${t.tileName}(${t.gridX},${t.gridY}) r${t.rotation} c${r2(t.confidence ?? 0)}`;

  if (!sameNames) {
    const needed = new Set(rawKvm.tilesNeeded ?? []);
    const matchesNeeded = (map) => needed.size > 0 && map.size === needed.size && [...map.keys()].every((k) => needed.has(k));
    let pick = a; // default: primary
    let why = 'kept kvm (primary)';
    if (!matchesNeeded(mapA) && matchesNeeded(mapB)) {
      pick = b;
      why = 'used fanmade (its tile set matches the PDF "Tiles needed" list)';
    } else if (!matchesNeeded(mapA) && !matchesNeeded(mapB) && B.length > A.length) {
      note(id, 'crosscheck', 'neither tile set matches "Tiles needed"; kept kvm');
    }
    note(
      id,
      'crosscheck',
      `tile SETS differ: kvm [${A.map(fmt).join('; ')}] vs fanmade [${B.map(fmt).join('; ')}] - ${why}`,
    );
    return pick;
  }

  const samePos = [...mapA].every(([k, t]) => {
    const u = mapB.get(k);
    return u.gridX === t.gridX && u.gridY === t.gridY;
  });

  // Same names, different positions -> choose one whole layout (mixing would collide).
  if (!samePos) {
    const useB = mean(B) > mean(a.tiles.filter(isKnown));
    note(
      id,
      'crosscheck',
      `tile POSITIONS differ: kvm [${A.map(fmt).join('; ')}] vs fanmade [${B.map(fmt).join('; ')}] - kept ${useB ? 'fanmade' : 'kvm'} (higher mean confidence)`,
    );
    return useB ? b : a;
  }

  const outTiles = a.tiles.filter((t) => !isKnown(t));
  for (const t of A) {
    const u = mapB.get(key(t));
    if (!(u.confidence > 0)) {
      outTiles.push(t); // fan-made record carries no rotation data for this tile
    } else if (u.rotation === t.rotation) {
      outTiles.push({ ...t, confidence: Math.max(t.confidence ?? 0, 0.9) });
    } else {
      const pickU = (u.confidence ?? 0) > (t.confidence ?? 0);
      note(
        id,
        'crosscheck',
        `rotation disagrees for ${t.tileName}: kvm r${t.rotation} (c${r2(t.confidence ?? 0)}) vs fanmade r${u.rotation} (c${r2(u.confidence ?? 0)}) - kept ${pickU ? 'fanmade' : 'kvm'}`,
      );
      outTiles.push(pickU ? { ...t, rotation: u.rotation, confidence: u.confidence } : t);
    }
  }
  return { tiles: outTiles, boards: a.boards.length > 1 ? a.boards : [outTiles] };
}

// ---------------------------------------------------------------------------
// Assemble
// ---------------------------------------------------------------------------
const list = [];
const push = (res) => list.push(res);
const files = fs.readdirSync(RAW).filter((f) => f.endsWith('.json'));
const ids = files.map((f) => f.replace(/\.json$/, ''));

// WM
for (const id of ids.filter((i) => /^wm-\d+$/.test(i)).sort()) {
  const raw = readRaw(id);
  if (raw.duplicateOf) continue;
  const n = Number(id.slice(3));
  push(build(applyRawOverride(id, raw), { id, source: 'wm', code: `WM${n}` }));
}

// Kvm (+ fanmade cross-check)
for (const id of ids.filter((i) => /^kvm-\d+$/.test(i)).sort()) {
  const n = Number(id.slice(4));
  const raw = readRaw(id);
  const fanId = `fanmade-${String(n).padStart(2, '0')}`;
  let tilesOverride;
  if (ids.includes(fanId) && !OVERRIDES[id]?.skipFanmade) {
    const fan = readRaw(fanId);
    tilesOverride = crossCheck(id, raw, fan);
  }
  push(
    build(applyRawOverride(id, raw), {
      id,
      source: 'kvm',
      code: `Kvm${String(n).padStart(2, '0')}`,
      tilesOverride,
      authorDefault: 'KristovM',
    }),
  );
}

// KvmGN (rebuilt from the fan-made transcriptions)
const GN = [
  ['kvmgn-2a', 20, 'KvmGN2-1'],
  ['kvmgn-2b', 21, 'KvmGN2-2'],
  ['kvmgn-2c', 22, 'KvmGN2-3'],
  ['kvmgn-3a', 23, 'KvmGN3-1'],
  ['kvmgn-3b', 24, 'KvmGN3-2'],
  ['kvmgn-3c', 25, 'KvmGN3-3'],
  ['kvmgn-3d', 26, 'KvmGN3-4'],
  ['kvmgn-3e', 27, 'KvmGN3-5'],
  ['kvmgn-3f', 28, 'KvmGN3-6'],
];
for (const [id, fan, code] of GN) {
  const raw = readRaw(`fanmade-${fan}`);
  push(build(applyRawOverride(id, raw), { id, source: 'kvmgn', code, authorDefault: 'KristovM' }));
}

// DD1-3 from fanmade-29..31; DD4 = dd-04 text + fanmade-32 tiles
for (const [id, fan, code] of [
  ['dd-01', 29, 'DD1'],
  ['dd-02', 30, 'DD2'],
  ['dd-03', 31, 'DD3'],
]) {
  push(build(applyRawOverride(id, readRaw(`fanmade-${fan}`)), { id, source: 'dd', code, authorDefault: 'Doug Dinneen' }));
}
{
  const raw = readRaw('dd-04');
  const fan = readRaw('fanmade-32');
  const merged = { ...raw, tiles: fan.tiles, extraBoards: [] };
  push(build(applyRawOverride('dd-04', merged), { id: 'dd-04', source: 'dd', code: 'DD4', authorDefault: 'Doug Dinneen' }));
}

/** Overrides may replace any *raw* field first (used for wm-09, which is image-only). */
function applyRawOverride(id, raw) {
  const o = OVERRIDES[id]?.raw;
  const out = o ? { ...raw, ...o } : raw;
  // overrides[id].tileFixes {tileName: {tileName?, rotation?, confidence?, faceMismatch?, why}}: a tile checked against the printed map
  // (scripts/missions/tile-correlate.py + the token-grid.py overlay); applied to the raw tile BEFORE the map-ready checks.
  const fixes = OVERRIDES[id]?.tileFixes;
  if (!fixes) return out;
  return {
    ...out,
    tiles: (out.tiles ?? []).map((t) => {
      const f = fixes[t.tileName];
      if (!f) return t;
      const { why: _why, ...rest } = f;
      return { ...t, ...rest };
    }),
  };
}

// Classic (1st edition) fan missions: raw/classic-<id>.json from extract-classic.py (text) + classic-map.py (tiles).
for (const id of ids.filter((i) => /^classic-/.test(i)).sort()) {
  const raw = readRaw(id);
  push(build(applyRawOverride(id, raw), { id, source: 'classic', code: raw.code, authorDefault: cleanClassicAuthor(raw.credits) }));
}
function cleanClassicAuthor(credits) {
  const a = (credits ?? []).join(' ').trim();
  return a ? a.replace(/^an?\s+(.*?)\s+mission$/i, '$1').replace(/\.$/, '') : undefined;
}

// --- overrides, tags, arcs, ordering ----------------------------------------
const SOURCE_ORDER = { wm: 0, kvm: 1, kvmgn: 2, dd: 3, fanmade: 4, udo: 5, classic: 6 };
const sortKey = (m) => {
  if (m.source === 'classic') return [SOURCE_ORDER.classic, 0, m.id]; // natural id order (classic-a09 < classic-a10 < classic-c01)
  const mm = /^(\w+?)-(\d+)([a-z]?)$/.exec(m.id);
  return [SOURCE_ORDER[m.source], Number(mm[2]), mm[3] ?? ''];
};
const missions = list.map((r) => r.m);
for (const r of list) {
  const m = r.m;
  m.tags = autoTags(m, r.raw);
  const arc = autoArc(m);
  if (arc) m.arc = arc;
  const o = OVERRIDES[m.id];
  if (o) {
    for (const [k, v] of Object.entries(o)) {
      if (k === 'tokens' || k === 'tokensDrop' || k === 'tokensAdd' || k === 'tileConfidence' || k === 'tileFixes' || k === 'skipFanmade' || k === 'extraMapsMeta' || k === 'raw' || k === 'why' || k === 'textFixes' || k === 'addTags' || k === 'removeTags' || k === '_comment') continue;
      if (v === null) delete m[k];
      else m[k] = v;
    }
    // overrides.tileConfidence {tileName: 0..1}: a human checked the tile against the printed map (detector confidence is low on near-symmetric art)
    if (o.tileConfidence) for (const t of m.tiles) if (o.tileConfidence[t.tileName] !== undefined) t.confidence = o.tileConfidence[t.tileName];
    if (o.why) note(m.id, o.mapReady === false ? 'unmapped' : 'info', `override: ${o.why}`);
    if (o.addTags) m.tags = [...new Set([...m.tags, ...o.addTags])].sort();
    if (o.removeTags) m.tags = m.tags.filter((t) => !o.removeTags.includes(t));
    if (o.addTags?.some((t) => ['christmas', 'easter', 'halloween', 'thanksgiving', 'new-year', 'valentine'].includes(t)) && !m.tags.includes('seasonal'))
      m.tags = [...m.tags, 'seasonal'].sort();
    // Re-derive materials when tiles were overridden and materials weren't.
    if (o.tiles && !o.materials) {
      const mats = new Set(m.tiles.map((t) => tileExpansion(t.tileName)));
      m.materials = EXPANSION_ORDER.filter((e) => mats.has(e));
    }
  }
}
// --- shortened texts (shortened.json): replaces intro / objectives / specialRules after clean-up ---------------------
const textLen = (m) => (m.intro ?? '').length + m.objectives.reduce((a, o) => a + o.length, 0) + m.specialRules.reduce((a, r) => a + r.title.length + r.description.length, 0);
for (const m of missions) {
  const sh = SHORTENED[m.id];
  if (!sh) continue;
  const before = textLen(m);
  if (sh.intro !== undefined) m.intro = sh.intro;
  if (sh.objectives) m.objectives = sh.objectives;
  if (sh.specialRules) m.specialRules = sh.specialRules.map((r) => ({ title: tidyRuleTitle(r.title), description: r.description }));
  const after = textLen(m);
  note(m.id, 'shortened', `${before} -> ${after} chars (${Math.round((100 * (before - after)) / before)}% cut)`);
}
// --- text review (text-review.json): full replacement values, wins over overrides + shortened ---------------------
{
  const byId = new Map(missions.map((m) => [m.id, m]));
  for (const [id, tr] of Object.entries(TEXT_REVIEW)) {
    if (id === '_comment') continue;
    const m = byId.get(id);
    if (!m) {
      console.warn(`text-review.json: unknown mission id ${id}`);
      continue;
    }
    if (tr.intro !== undefined) m.intro = tr.intro;
    if (tr.objectives) m.objectives = tr.objectives;
    if (tr.objectivesOrdered !== undefined) m.objectivesOrdered = tr.objectivesOrdered;
    if (tr.specialRules) m.specialRules = tr.specialRules.map((r) => ({ title: tidyRuleTitle(r.title), description: r.description }));
    note(m.id, 'text-review', tr.why ?? 'text corrected');
  }
}
// Fail loudly if any U+FFFD survived (cleanText repairs it, but text-review.json is applied after that).
for (const m of missions) {
  const fields = [["title", m.title], ["intro", m.intro]];
  (m.objectives ?? []).forEach((o, i) => fields.push([`objectives[${i}]`, o]));
  (m.specialRules ?? []).forEach((r, i) => {
    fields.push([`specialRules[${i}].title`, r.title], [`specialRules[${i}].description`, r.description]);
  });
  for (const [f, v] of fields) {
    if (typeof v === "string" && v.includes("\uFFFD")) throw new Error(`U+FFFD replacement character in ${m.id} ${f}`);
  }
}
// --- tokens (scripts/missions/tokens/<id>.json from detect-tokens.py) ---------------
const TOKEN_DIR = path.join(HERE, 'tokens');
// Vision transcriptions (tokens-vision/<id>.json): tokens read by eye from the printed map, see tokens-vision/README.md.
const VISION_DIR = path.join(HERE, 'tokens-vision');
const readVision = (id) => {
  const f = path.join(VISION_DIR, `${id}.json`);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
};
const GRID = 128;
// A vision token within this distance (library px = 0.3 tile) of a detection of the same kind confirms it instead of adding a duplicate.
const VISION_DEDUPE = 0.3 * 128;
const tokenKind = (n) => n.replace(/[-_](Red|Green|Blue|White)$/, '').replace(/^Door-(Open|Closed)$/, 'Door');
// Catalog token names we import (all exist in assetManifest.ts). Spawns / start zone / exit / doors are reliable
// (precision ~97-100%, see tokens-report.md). Objectives and crates are often drawn as art rather than tokens, so
// only hits >= TOKEN_WEAK_MIN_SCORE are kept (a partial list; `tokensPartial` is always true).
const TOKEN_RELIABLE = new Set([
  'Spawn-Red', 'Spawn-Blue', 'Spawn-Green', 'Spawn-StartingSpawn', 'Survivor Starting Zone', 'Exit',
  'Door-Closed-Red', 'Door-Closed-Green', 'Door-Closed-Blue', 'Door-Open-Red', 'Door-Open-Blue', 'Door-Open_Green',
  // cars: 24/24 detections checked by eye (scores >= 0.92), the printed car cards are distinctive
  'Car-PoliceCar', 'Car-PimpMobile',
]);
const TOKEN_WEAK = new Set(['Objective-Red', 'Objective-Green', 'Objective-Blue', 'Pimweapon Crate', 'Trapdoor']);
const TOKEN_WEAK_MIN_SCORE = 0.82; // was 0.9: all 102 detections in 0.82-0.9 were checked by eye on the maps and are real objectives/crates (0 false positives)
const TOKEN_WEAK_MIN = { Trapdoor: 0.85 }; // the one hit (wm-47 plaza grate, 0.863) is right; art-like tokens need more proof
// PlacedToken.scale where the printed size differs from defaultTokenScale (see mission-generator.md, "Library tokens").
// Keyed by exact token name or by the colour-less family ("Door-Closed").
const TOKEN_SCALE = { 'Car-PoliceCar': 0.48, 'Car-PimpMobile': 0.48 }; // printed car cards are ~0.39 tile long, the 52x100 art is 0.35 at the default scale
// Our Door-Closed art is drawn with its bar on the left at rotation 0, the detection templates have it at the bottom.
const DOOR_ROT_OFFSET = 270;
// Car templates are horizontal: the police car faces right at template angle 0 (app art: nose up -> +90), the pimp mobile faces left (+270).
const CAR_ROT_OFFSET = { 'Car-PoliceCar': 90, 'Car-PimpMobile': 270 };
/** Per detected board: raw tile min (normalisation) and the x offset build-library gave that board (layoutTiles). */
function boardFrames(raw) {
  const lists = [raw.tiles ?? [], ...(raw.extraBoards ?? []).map((b) => b.tiles ?? [])].filter((b) => b.length);
  const frames = [];
  let offset = 0;
  for (const l of lists) {
    const minX = Math.min(...l.map((t) => t.gridX));
    const minY = Math.min(...l.map((t) => t.gridY));
    const width = Math.max(...l.map((t) => t.gridX - minX)) + 1;
    frames.push({ minX, minY, offset });
    offset += Math.ceil(width) + 1;
  }
  return frames;
}
/** Library-coordinate tokens of mission `m` from tokens/<id>.json (or the overrides). `ignoreReady` = proposals. */
function libraryTokens(m, rawRec, ignoreReady) {
  const file = path.join(TOKEN_DIR, `${m.id}.json`);
  const o = OVERRIDES[m.id] ?? {};
  if ((!m.mapReady && !ignoreReady) || o.tokensDrop === true) return [];
  const vision = readVision(m.id);
  let toks;
  if (Array.isArray(o.tokens)) {
    toks = o.tokens.map((t) => ({ ...t })); // already in library coordinates: replaces detection
  } else {
    toks = [];
    if (fs.existsSync(file)) {
      const frames = boardFrames(rawRec);
      const drop = new Set([...(Array.isArray(o.tokensDrop) ? o.tokensDrop : []), ...(vision?.drop ?? [])]); // indexes into tokens/<id>.json
      const confirm = new Map((vision?.confirm ?? []).map((c) => (typeof c === 'number' ? [c, {}] : [c.i, c])));
      JSON.parse(fs.readFileSync(file, 'utf8')).forEach((t, idx) => {
        if (drop.has(idx)) return;
        const conf = confirm.get(idx);
        const name = conf?.tokenName ?? t.tokenName;
        // Classic fan missions (detect-classic-tokens.py): the detector already applied its per-kind score floors and writes the final
        // Classic token name, rotation (= PlacedToken.rotation, no offsets) and printed-size `scale`.
        const classic = name.startsWith('classic-');
        const keep = !!conf || classic || TOKEN_RELIABLE.has(name) || (TOKEN_WEAK.has(name) && t.score >= (TOKEN_WEAK_MIN[name] ?? TOKEN_WEAK_MIN_SCORE));
        const f = frames[t.board];
        if (!keep || !f) return;
        const x = t.x - f.minX * GRID + f.offset * GRID;
        const y = t.y - f.minY * GRID;
        const gx = x / GRID;
        const gy = y / GRID;
        // Classic spawn / exit tokens print centred on the board edge: allow a 0.12 tile margin around the tiles.
        const slack = classic ? 0.12 : 0;
        if (!m.tiles.some((u) => gx >= u.gridX - slack && gx < u.gridX + 1 + slack && gy >= u.gridY - slack && gy < u.gridY + 1 + slack)) {
          note(m.id, 'warning', `token ${t.tokenName} at (${r2(x)}, ${r2(y)}) lies outside every tile - dropped`);
          return;
        }
        const tok = { tokenName: name, x: r2(x), y: r2(y), rotation: (((Math.round(t.rotation) + (name.startsWith('Door-') ? DOOR_ROT_OFFSET : CAR_ROT_OFFSET[name] ?? 0)) % 360) + 360) % 360, confidence: r2(conf ? Math.max(t.score, 0.9) : t.score) };
        const sc = classic ? t.scale : TOKEN_SCALE[name] ?? TOKEN_SCALE[name.replace(/[-_](Red|Green|Blue)$/, '')];
        if (sc) tok.scale = sc;
        toks.push(tok);
      });
    }
  }
  // overrides.tokensAdd: hand-placed tokens {tokenName, board (0-based), x, y (board-local world px, 128/tile, board's tile min = 0,0), rotation?, scale?}
  for (const a of o.tokensAdd ?? []) {
    const f = boardFrames(rawRec)[a.board ?? 0];
    if (!f) continue;
    const tok = { tokenName: a.tokenName, x: r2(a.x + f.offset * GRID), y: r2(a.y), rotation: a.rotation ?? 0, confidence: 1 };
    if (a.scale) tok.scale = a.scale;
    toks.push(tok);
  }
  if (vision) mergeVision(m, rawRec, vision, toks);
  if (m.id.startsWith('classic-')) applyClassicFixes(m, toks);
  return toks;
}
// --- Classic hand fixes (token-fixes/<id>.json, see token-fixes/README.md) -----------------------------------------
const FIX_DIR = path.join(HERE, 'token-fixes');
const FIX_MATCH = 0.3 * GRID; // remove / replace match the nearest token of that name within 0.3 tile
const CLASSIC_IMG = path.join(HERE, '..', '..', 'public', 'images');
const CLASSIC_FOLDER = new Map(); // classic token id -> 'tokens' | 'objectives'
for (const d of ['tokens', 'objectives']) {
  const dir = path.join(CLASSIC_IMG, d);
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (/^classic-.*\.png$/.test(f)) CLASSIC_FOLDER.set(f.slice(0, -4), d);
}
let classicScaleCache = null;
/** Default PlacedToken.scale of a Classic token = median scale the detector gave tokens of that name, else printed-fraction * 128 / art width. */
function classicDefaultScale(name) {
  if (!classicScaleCache) {
    const by = {};
    for (const f of fs.readdirSync(TOKEN_DIR)) {
      if (!/^classic-.*\.json$/.test(f)) continue;
      for (const t of JSON.parse(fs.readFileSync(path.join(TOKEN_DIR, f), 'utf8'))) (by[t.tokenName] ??= []).push(t.scale);
    }
    classicScaleCache = {};
    for (const [k, v] of Object.entries(by)) classicScaleCache[k] = v.sort((a, b) => a - b)[v.length >> 1];
  }
  if (classicScaleCache[name]) return classicScaleCache[name];
  const frac = /Spawn-Point/.test(name) ? 0.2 : /Starting-Area/.test(name) ? 0.16 : /Exit/.test(name) ? 0.2 : /Door/.test(name) ? 0.13 : /Objective/.test(name) ? 0.1 : /Car-/.test(name) ? 0.4 : /Switch/.test(name) ? 0.125 : 0.125;
  const buf = fs.readFileSync(path.join(CLASSIC_IMG, CLASSIC_FOLDER.get(name), name + '.png'));
  return Math.round(((frac * GRID) / buf.readUInt32BE(16)) * 1000) / 1000;
}
const normRot = (r) => (((Math.round(r) % 360) + 360) % 360);
/** Apply token-fixes/<id>.json to `toks` (library coordinates, mutated). Throws on an unmatched remove/replace, an unknown token name or an add outside the map. */
function applyClassicFixes(m, toks) {
  const file = path.join(FIX_DIR, `${m.id}.json`);
  if (!fs.existsSync(file)) return;
  const fx = JSON.parse(fs.readFileSync(file, 'utf8'));
  const fail = (msg) => {
    throw new Error(`token-fixes/${m.id}.json: ${msg}`);
  };
  const known = (n, where) => {
    if (!CLASSIC_FOLDER.has(n)) fail(`${where}: unknown token name "${n}" (see token-fixes/README.md)`);
  };
  const near = (ref, where) => {
    known(ref.tokenName, where);
    let best = null;
    let bd = FIX_MATCH;
    for (const t of toks) {
      if (t.tokenName !== ref.tokenName) continue;
      const d = Math.hypot(t.x - ref.x, t.y - ref.y);
      if (d <= bd) {
        best = t;
        bd = d;
      }
    }
    if (!best) fail(`${where}: no detected ${ref.tokenName} within 0.3 tile of (${ref.x}, ${ref.y}) - stale fix?`);
    return best;
  };
  for (const [i, r] of (fx.remove ?? []).entries()) toks.splice(toks.indexOf(near(r, `remove[${i}]`)), 1);
  for (const [i, r] of (fx.replace ?? []).entries()) {
    const t = near(r.from, `replace[${i}]`);
    const to = r.to ?? {};
    if (to.tokenName) {
      known(to.tokenName, `replace[${i}].to`);
      if (to.tokenName !== t.tokenName) {
        t.tokenName = to.tokenName;
        t.scale = classicDefaultScale(to.tokenName);
      }
    }
    if (to.x != null) t.x = r2(to.x);
    if (to.y != null) t.y = r2(to.y);
    if (to.rotation != null) t.rotation = normRot(to.rotation);
    if (to.scale != null) t.scale = to.scale;
    t.confidence = 1;
  }
  for (const [i, a] of (fx.add ?? []).entries()) {
    known(a.tokenName, `add[${i}]`);
    const gx = a.x / GRID;
    const gy = a.y / GRID;
    if (!m.tiles.some((u) => gx >= u.gridX - 0.2 && gx < u.gridX + 1.2 && gy >= u.gridY - 0.2 && gy < u.gridY + 1.2)) fail(`add[${i}]: ${a.tokenName} at (${a.x}, ${a.y}) is outside every tile`);
    toks.push({ tokenName: a.tokenName, x: r2(a.x), y: r2(a.y), rotation: normRot(a.rotation ?? 0), confidence: 1, scale: a.scale ?? classicDefaultScale(a.tokenName) });
  }
}
/**
 * Merge the tokens of tokens-vision/<id>.json into `toks` (library coordinates, mutated). A vision token is
 * {tokenName, tile, board?, cell:[row,col] | at:[fx,fy], rotation?, scale?}: tile name + position inside that tile AS DRAWN
 * on the map (rotated frame; cell = 3x3 zone cell centre, at = fraction 0..1 of the tile). Within VISION_DEDUPE of a token of the
 * same kind it confirms that token (the detector's position/rotation is kept, the vision name wins, confidence 1).
 */
function mergeVision(m, rawRec, vision, toks) {
  const frames = boardFrames(rawRec);
  const boardOf = (gx) => {
    let b = 0;
    frames.forEach((f, i) => {
      if (gx >= f.offset - 0.5 + 0.01) b = i;
    });
    return b;
  };
  for (const v of vision.tokens ?? []) {
    const board = v.board ?? 0;
    const tile = m.tiles.find((t) => t.tileName === v.tile && boardOf(t.gridX) === board);
    if (!tile) {
      note(m.id, 'warning', `vision token ${v.tokenName}: tile ${v.tile} (board ${board}) not in the mission - skipped`);
      continue;
    }
    const [fx, fy] = v.at ?? [((v.cell?.[1] ?? 1) + 0.5) / 3, ((v.cell?.[0] ?? 1) + 0.5) / 3];
    const x = r2((tile.gridX + fx) * GRID);
    const y = r2((tile.gridY + fy) * GRID);
    const rot = ((Math.round(v.rotation ?? 0) % 360) + 360) % 360;
    const near = toks.find((t) => !t._vision && tokenKind(t.tokenName) === tokenKind(v.tokenName) && Math.hypot(t.x - x, t.y - y) <= VISION_DEDUPE);
    if (near) {
      near.tokenName = v.tokenName;
      near.confidence = 1;
      near._vision = true;
      continue;
    }
    const tok = { tokenName: v.tokenName, x, y, rotation: rot, confidence: 1, _vision: true };
    const sc = v.scale ?? TOKEN_SCALE[v.tokenName] ?? TOKEN_SCALE[v.tokenName.replace(/[-_](Red|Green|Blue)$/, '')];
    if (sc) tok.scale = sc;
    toks.push(tok);
  }
  for (const t of toks) delete t._vision;
}
/** The raw board record the token detector worked on (raw/<id>.json), else the one the library was built from (wm-09: overrides.raw). */
function tokenRaw(id, r) {
  const f = path.join(RAW, `${id}.json`);
  if (fs.existsSync(f)) {
    const raw = readRaw(id);
    if ((raw.tiles ?? []).length) return (raw.extraBoards ?? []).length || !(r.raw?.extraBoards ?? []).length ? raw : r.raw; // kvm-17: floors 2-3 come from the override
  }
  return r.raw;
}
const hasTokenSource = (id) => Array.isArray((OVERRIDES[id] ?? {}).tokens) || fs.existsSync(path.join(TOKEN_DIR, `${id}.json`)) || fs.existsSync(path.join(VISION_DIR, `${id}.json`));
const tokenTotals = {};
let tokenMissions = 0;
for (const r of list) {
  const m = r.m;
  const o = OVERRIDES[m.id] ?? {};
  if (!m.mapReady || o.tokensDrop === true) continue;
  const toks = hasTokenSource(m.id) ? libraryTokens(m, tokenRaw(m.id, r), false) : [];
  if (toks.length === 0) continue;
  m.tokens = toks;
  m.tokensPartial = true;
  tokenMissions++;
  for (const t of toks) tokenTotals[t.tokenName] = (tokenTotals[t.tokenName] ?? 0) + 1;
}
console.log(`Tokens: ${tokenMissions} missions; ` + Object.entries(tokenTotals).sort().map(([k, v]) => `${k} ${v}`).join(', '));

// --- mission reviews (scripts/missions/review/{proposals,reviews}; see review/README.md) ---------------------------
// Approved (with --include-reviewed also reviewed) reconstructions replace tiles + tokens, highest priority.
const REVIEW_DIR = path.join(HERE, 'review');
const CLI = process.argv.slice(2);
function readJsonDir(dir) {
  const res = {};
  if (!fs.existsSync(dir)) return res;
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.json')) res[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  return res;
}
const reviewProposals = readJsonDir(path.join(REVIEW_DIR, 'proposals'));
const reviewReviews = readJsonDir(path.join(REVIEW_DIR, 'reviews'));
/** Token names of the app catalog = the art files (tokens/objectives/survivors/zombies). */
const TOKEN_NAME_SET = new Set();
for (const d of ['tokens', 'objectives', 'survivors', 'zombies']) {
  const dir = path.join(HERE, '..', '..', 'public', 'images', d);
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith('.png')) TOKEN_NAME_SET.add(f.slice(0, -4));
}
const reviewResult = applyMissionReviews(missions, reviewProposals, reviewReviews, {
  accept: CLI.includes('--include-reviewed') ? ['approved', 'reviewed'] : ['approved'],
  tileNames: TILE_NAMES,
  tokenNames: TOKEN_NAME_SET,
  tileExpansion,
  expansionOrder: EXPANSION_ORDER,
});
for (const p of reviewResult.problems) note(p.id, p.severity === 'info' ? 'review' : p.severity === 'error' ? 'unmapped' : 'warning', `mission review: ${p.message}`);
if (reviewResult.applied.length) console.log(`Mission reviews applied: ${reviewResult.applied.join(', ')}`);

// --- proposals: node scripts/missions/build-library.mjs --proposals [--force] [id ...] ----------------------------
// Writes review/proposals/<id>.json (the editable reconstruction the annotator's mission mode shows) from the same
// data the library is built from: tiles after overrides + tokens (reliable detections, also for missions that are not
// map-ready) + the position of the official map picture in library coordinates. Never overwrites unless --force.
function pngSize(file) {
  try {
    const b = fs.readFileSync(file);
    if (b.length > 24 && b.toString('latin1', 1, 4) === 'PNG') return [b.readUInt32BE(16), b.readUInt32BE(20)];
  } catch {
    /* missing */
  }
  return null;
}
/** Official map picture(s) placed in library world px (same maths as detect-tokens.py grid_info / to_world). */
function imageFrames(rawRec, id) {
  const boards = [rawRec, ...(rawRec.extraBoards ?? [])].filter((b) => (b.tiles ?? []).length);
  const frames = boardFrames(rawRec);
  const out = [];
  boards.forEach((b, bi) => {
    const file = b.mapFile;
    const size = file && pngSize(path.join(HERE, 'work', id, file));
    if (!size || !frames[bi]) return;
    const [W, H] = size;
    const ex = Math.max(...b.tiles.map((t) => t.gridX)) + 1;
    const ey = Math.max(...b.tiles.map((t) => t.gridY)) + 1;
    const inset = (b.rotationDetection ?? rawRec.rotationDetection ?? {}).inset ?? 0;
    const ix = W * inset;
    const iy = H * inset;
    const cw = (W - 2 * ix) / ex;
    const ch = (H - 2 * iy) / ey;
    const f = frames[bi];
    out.push({
      file,
      x: r2((-ix / cw) * GRID - f.minX * GRID + f.offset * GRID),
      y: r2((-iy / ch) * GRID - f.minY * GRID),
      w: r2((W / cw) * GRID),
      h: r2((H / ch) * GRID),
    });
  });
  return out;
}
// node scripts/missions/build-library.mjs --geometry : work/geometry.json = per mission the flat library layout (tiles, current tokens,
// official map picture placement) that token-grid.py draws its overlay on (git-ignored work dir; see tokens-vision/README.md).
if (CLI.includes('--geometry')) {
  const geo = {};
  for (const r of list) {
    const m = r.m;
    const raw = hasTokenSource(m.id) || (r.raw?.tiles ?? []).length ? tokenRaw(m.id, r) : r.raw;
    geo[m.id] = { mapReady: m.mapReady, title: m.title, tiles: m.tiles, tokens: m.tokens ?? [], images: raw ? imageFrames(raw, m.id) : [], frames: raw ? boardFrames(raw) : [] };
  }
  fs.mkdirSync(path.join(HERE, 'work'), { recursive: true });
  fs.writeFileSync(path.join(HERE, 'work', 'geometry.json'), JSON.stringify(geo));
  console.log(`geometry.json: ${Object.keys(geo).length} missions`);
}
if (CLI.includes('--proposals')) {
  const force = CLI.includes('--force');
  const only = CLI.filter((a) => !a.startsWith('--'));
  fs.mkdirSync(path.join(REVIEW_DIR, 'proposals'), { recursive: true });
  let written = 0;
  for (const r of list) {
    const m = r.m;
    if (only.length && !only.includes(m.id)) continue;
    const file = path.join(REVIEW_DIR, 'proposals', `${m.id}.json`);
    if (fs.existsSync(file) && !force) continue;
    const noteCount = reviewNotes.length;
    const toks = hasTokenSource(m.id) ? libraryTokens(m, tokenRaw(m.id, r), true) : [];
    reviewNotes.length = noteCount; // libraryTokens re-notes dropped tokens already reported by the library pass
    const mine = reviewNotes.filter((n) => n.id === m.id && ['unmapped', 'crosscheck', 'warning', 'info'].includes(n.kind)).map((n) => `${n.kind}: ${n.text}`);
    const minConf = m.tiles.length ? Math.min(...m.tiles.map((t) => t.confidence)) : 0;
    const prop = {
      schemaVersion: 1,
      missionId: m.id,
      title: m.title,
      status: 'proposed',
      revision: 1,
      confidence: m.mapReady && minConf >= 0.7 ? 'medium' : 'low',
      notes: [
        `Auto-generated from the importer (tiles: rotation detection, min confidence ${r2(minConf)}; tokens: template-matching detector, reliable families plus objectives/crates >= ${TOKEN_WEAK_MIN_SCORE}).`,
        'Objectives, crates, cars and abominations printed as art, and tokens hidden under the legend, are probably missing - compare with the official map.',
        ...(m.mapReady ? [] : ['Not map-ready: the library currently treats this mission as text-only.']),
        ...mine,
      ].join('\n'),
      tiles: m.tiles.map((t, i) => ({ id: `tile-${i + 1}`, tileName: t.tileName, gridX: t.gridX, gridY: t.gridY, rotation: t.rotation })),
      tokens: toks.map((t, i) => ({ id: `token-${i + 1}`, tokenName: t.tokenName, x: t.x, y: t.y, rotation: t.rotation, ...(t.scale ? { scale: t.scale } : {}), confidence: t.confidence })),
      images: imageFrames(r.raw, m.id),
    };
    const dropped = (reviewNotes.find((n) => n.id === m.id && /tiles not in the catalog/.test(n.text))?.text ?? '').replace(/^.*\): /, '');
    if (dropped) prop.missingTiles = dropped.split(',').map((x) => x.trim());
    fs.writeFileSync(file, JSON.stringify(prop, null, 1) + '\n');
    written++;
  }
  console.log(`Proposals written: ${written} (existing ones kept${force ? ' unless matched by --force' : ''})`);
}

// --- extra maps: split the flat multi-board layout (boards side by side, one-cell gap) into LibraryMission.extraMaps ---
// Everything above (detection, cross-checks, reviews, proposals) works on the flat layout; the generated file stores the
// main map in tiles/tokens and each further printed map in extraMaps[] with its own local origin.
// overrides[id].extraMapsMeta = [{ label }] per extra map (default label 'Map N').
for (const r of list) {
  const m = r.m;
  const frames = r.raw ? boardFrames(r.raw) : [];
  if (frames.length < 2) continue;
  const boardOf = (gx) => {
    let b = 0;
    frames.forEach((f, i) => {
      if (gx >= f.offset - 0.5 + 0.01) b = i;
    });
    return b;
  };
  const meta = OVERRIDES[m.id]?.extraMapsMeta ?? [];
  const mainTiles = [];
  const extras = frames.slice(1).map((f, i) => ({ label: meta[i]?.label ?? `Map ${i + 2}`, tiles: [], tokens: [], mapReady: m.mapReady }));
  for (const t of m.tiles) {
    const b = boardOf(t.gridX);
    if (b === 0) mainTiles.push(t);
    else extras[b - 1].tiles.push({ ...t, gridX: t.gridX - frames[b].offset });
  }
  const mainTokens = [];
  for (const t of m.tokens ?? []) {
    const b = boardOf(t.x / GRID);
    if (b === 0) mainTokens.push(t);
    else extras[b - 1].tokens.push({ ...t, x: r2(t.x - frames[b].offset * GRID) });
  }
  const kept = extras.filter((e) => e.tiles.length > 0);
  if (kept.length === 0) continue;
  m.tiles = mainTiles;
  if (m.tokens) {
    if (mainTokens.length) m.tokens = mainTokens;
    else delete m.tokens;
  }
  for (const e of kept) if (e.tokens.length === 0) delete e.tokens;
  m.extraMaps = kept;
}

// --- adapted missions (scripts/missions/adapted/udo-NN.json -> source 'udo') -----------------------------------------
// Our own rewrites of Udo's 3D World Hall-of-Fame sheets: the map (tile cell + rotation, verified against the sheet with
// scripts/hof/map-from-sheet.py) and the printed tokens (scripts/hof/sheet-tokens.py, then reviewed by eye) are stored in
// tile units of the whole map (1 = one tile, 0,0 = top-left corner); text and reference are ours. Everything is validated
// here: catalog tiles, one box per physical tile number, no shared cell, tokens on a tile, known token names.
const ADAPTED_DIR = path.join(HERE, 'adapted');
if (fs.existsSync(ADAPTED_DIR)) {
  const tokenNames = new Set();
  for (const d of ['tokens', 'objectives', 'survivors', 'zombies']) {
    const dir = path.join(HERE, '..', '..', 'public', 'images', d);
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith('.png')) tokenNames.add(f.slice(0, -4));
  }
  for (const f of fs.readdirSync(ADAPTED_DIR).filter((x) => /^udo-[0-9]+\.json$/.test(x)).sort()) {
    const a = JSON.parse(fs.readFileSync(path.join(ADAPTED_DIR, f), 'utf8'));
    const problems = [];
    const tiles = a.map.tiles.map((t) => ({ tileName: t.tileName, gridX: t.col, gridY: t.row, rotation: t.rotation, confidence: 1 }));
    const nums = new Set();
    const cells = new Set();
    for (const t of tiles) {
      if (!TILE_NAMES.has(t.tileName)) problems.push(`unknown tile ${t.tileName}`);
      const n = physicalTile(t.tileName);
      if (nums.has(n)) problems.push(`tile ${n} used twice`);
      nums.add(n);
      const c = `${t.gridX},${t.gridY}`;
      if (cells.has(c)) problems.push(`cell ${c} used twice`);
      cells.add(c);
      if (![0, 90, 180, 270].includes(t.rotation)) problems.push(`bad rotation on ${t.tileName}`);
    }
    const tokens = (a.tokens ?? []).map((t) => {
      const tok = { tokenName: t.tokenName, x: r2(t.x * GRID), y: r2(t.y * GRID), rotation: t.rotation ?? 0, confidence: 1 };
      if (t.scale) tok.scale = t.scale;
      if (!tokenNames.has(t.tokenName)) problems.push(`unknown token ${t.tokenName}`);
      if (!tiles.some((u) => t.x >= u.gridX && t.x < u.gridX + 1 && t.y >= u.gridY && t.y < u.gridY + 1)) problems.push(`token ${t.tokenName} at (${t.x}, ${t.y}) lies outside every tile`);
      return tok;
    });
    if (problems.length) {
      note(a.id, 'warning', `adapted mission skipped: ${problems.join('; ')}`);
      continue;
    }
    const mats = new Set(tiles.map((t) => tileExpansion(t.tileName)));
    missions.push({
      id: a.id,
      source: 'udo',
      code: a.code,
      title: a.title,
      author: a.author,
      difficulty: a.difficulty,
      difficultyLabel: a.difficultyLabel,
      survivors: a.survivors,
      durationMin: a.durationMin,
      durationMax: a.durationMax,
      materials: EXPANSION_ORDER.filter((e) => mats.has(e)),
      intro: a.intro,
      objectives: a.objectives,
      objectivesOrdered: a.objectivesOrdered,
      specialRules: a.specialRules,
      tiles,
      mapReady: true,
      tags: [...new Set(['adapted', ...(a.tags ?? [])])].sort(),
      tokens,
      tokensPartial: true,
      reference: a.reference,
    });
    note(a.id, 'info', `adapted from ${a.reference.url} (${a.reference.version}); ${tiles.length} tiles, ${tokens.length} tokens`);
  }
}


// --- de-hyphenation (final pass, after text-review): PDF line-break hyphens ("Objec-tive") and ligature gaps ("fi rst") ---
// A break is joined only when the joined word is a standalone word elsewhere in the corpus (or in DEHYPHEN_ALLOW) and the
// hyphenated form is not a real compound (DEHYPHEN_DENY). Every change is logged in review.md ("De-hyphenation").
const DEHYPHEN_ALLOW = new Set(['explode', 'explore', 'previous', 'represents', 'recommended', 'flown', 'serious', 'problems', 'electricians']);
const DEHYPHEN_DENY = new Set(['re-roll', 're-rolled', 're-activates', 're-explored', 're-supply', 'ex-military', 'ex-drivers', 'ex-boss', 'ex-boyfriend', 'ex-customers', 'north-west', 'north-east', 'south-west', 'south-east', 'off-line', 'lock-up', 'lock-ups', 'door-opening', 'check-ups', 'ka-boom', 'break-out']);
const SPLIT_PAIRS = new Set(['seri ous', 'prob lems', 'fl own', 'fi rst']); // ligature gaps whose joined word may not occur elsewhere
{
  const fieldsOf = (m) => [
    ['intro', () => m.intro, (v) => (m.intro = v)],
    ...m.objectives.map((_, i) => [`objectives[${i}]`, () => m.objectives[i], (v) => (m.objectives[i] = v)]),
    ...m.specialRules.flatMap((_, i) => [
      [`specialRules[${i}].title`, () => m.specialRules[i].title, (v) => (m.specialRules[i].title = v)],
      [`specialRules[${i}].description`, () => m.specialRules[i].description, (v) => (m.specialRules[i].description = v)],
    ]),
  ];
  const corpus = new Set();
  for (const m of missions) for (const [, get] of fieldsOf(m)) {
    for (const w of (get() ?? '').matchAll(/(?<![A-Za-z'’-])[A-Za-z]+(?![A-Za-z'’-])/g)) corpus.add(w[0].toLowerCase());
  }
  const known = (w) => corpus.has(w) || DEHYPHEN_ALLOW.has(w);
  const matchCase = (orig, w) => (orig[0] === orig[0].toUpperCase() ? w[0].toUpperCase() + w.slice(1) : w);
  let dehyphenCount = 0;
  for (const m of missions) {
    for (const [field, get, set] of fieldsOf(m)) {
      const before = get();
      if (typeof before !== 'string' || !before) continue;
      let after = before.replace(/\b([A-Za-z]+)-(\s*)([a-z]+)\b/g, (all, a, sp, b) => {
        if (DEHYPHEN_DENY.has(`${a}-${b}`.toLowerCase())) return all;
        const j = (a + b).toLowerCase();
        return known(j) && j !== a.toLowerCase() && j !== b ? matchCase(a, a + b) : all;
      });
      after = after.replace(/(?<![A-Za-z'’-])([A-Za-z]{2,9}) ([a-z]+)(?![A-Za-z’'-])/g, (all, a, b) => {
        const j = (a + b).toLowerCase();
        if (SPLIT_PAIRS.has(all.toLowerCase())) return matchCase(a, a + b);
        // first part is not a word anywhere in the corpus, joined form is (e.g. "fi rst")
        return !corpus.has(a.toLowerCase()) && /^(fi|fl|ff|ffi|ffl)$/i.test(a) && known(j) ? matchCase(a, a + b) : all;
      });
      if (after !== before) {
        set(after);
        dehyphenCount++;
        note(m.id, 'dehyphen', `${field}: ${[...diffWords(before, after)].join('; ')}`);
      }
    }
  }
  console.log(`De-hyphenation: ${dehyphenCount} fields changed`);
}
function* diffWords(a, b) {
  const x = a.split(/\s+/);
  const y = b.split(/\s+/);
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { i++; j++; continue; }
    // find how many source tokens merged into y[j]
    let k = i + 1;
    while (k < x.length && x.slice(i, k).join('').replace(/-/g, '') !== y[j].replace(/-/g, '') && k - i < 4) k++;
    yield `${x.slice(i, k).join(' ')} -> ${y[j]}`;
    i = k;
    j++;
  }
}

missions.sort((a, b) => {
  const ka = sortKey(a);
  const kb = sortKey(b);
  return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]), 'en', { numeric: true });
});

// --- token clamping (final pass, after every token source / fix / review / extra-map split) ---------------------------
// A token's rendered footprint (image natural size x scale, rotated AABB, centred on x/y - see token-footprint.mjs) must lie
// inside its map: inside the bounding box of the map's tiles and with its centre on a tile (L-shaped maps / holes). Tokens that
// stick out are shifted inward by the minimum amount; tokens already inside are not touched. Every move is logged in review.md.
const clampStats = { moved: 0, maxMove: 0, bySource: {} };
function clampTokens(m, mapLabel, tiles, tokens) {
  if (!tiles.length || !tokens?.length) return;
  const x0 = Math.min(...tiles.map((t) => t.gridX)) * GRID;
  const y0 = Math.min(...tiles.map((t) => t.gridY)) * GRID;
  const x1 = (Math.max(...tiles.map((t) => t.gridX)) + 1) * GRID;
  const y1 = (Math.max(...tiles.map((t) => t.gridY)) + 1) * GRID;
  const EPS = 0.005;
  for (const t of tokens) {
    const h = tokenHalfExtents(t);
    if (!h) continue;
    const [hw, hh] = h;
    if (t.x - hw >= x0 - EPS && t.x + hw <= x1 + EPS && t.y - hh >= y0 - EPS && t.y + hh <= y1 + EPS) continue;
    // allowed centre range (rounded inward so the 2-decimal coordinates keep the footprint inside)
    const lx = Math.ceil((x0 + hw) * 100) / 100;
    const hx = Math.floor((x1 - hw) * 100) / 100;
    const ly = Math.ceil((y0 + hh) * 100) / 100;
    const hy = Math.floor((y1 - hh) * 100) / 100;
    if (lx > hx || ly > hy) continue; // map smaller than the token: nothing sensible to do
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    let nx = clamp(t.x, lx, hx);
    let ny = clamp(t.y, ly, hy);
    const onTile = (x, y) => tiles.some((u) => x >= u.gridX * GRID && x <= (u.gridX + 1) * GRID && y >= u.gridY * GRID && y <= (u.gridY + 1) * GRID);
    if (!onTile(nx, ny)) {
      // hole / concave corner: nearest point (within the allowed range) of any covered cell
      let best = null;
      for (const u of tiles) {
        const cx = clamp(t.x, Math.max(lx, u.gridX * GRID), Math.min(hx, (u.gridX + 1) * GRID));
        const cy = clamp(t.y, Math.max(ly, u.gridY * GRID), Math.min(hy, (u.gridY + 1) * GRID));
        const d = Math.hypot(cx - t.x, cy - t.y);
        if (!best || d < best.d) best = { cx, cy, d };
      }
      if (best) {
        nx = best.cx;
        ny = best.cy;
      }
    }
    nx = r2(nx);
    ny = r2(ny);
    const dx = r2(nx - t.x);
    const dy = r2(ny - t.y);
    if (dx === 0 && dy === 0) continue;
    note(m.id, 'clamp', `${mapLabel}: ${t.tokenName} (${t.x}, ${t.y}) dx ${dx}, dy ${dy}`);
    t.x = nx;
    t.y = ny;
    clampStats.moved++;
    clampStats.maxMove = Math.max(clampStats.maxMove, Math.hypot(dx, dy));
    clampStats.bySource[m.source] = (clampStats.bySource[m.source] ?? 0) + 1;
  }
}
for (const m of missions) {
  if (!m.mapReady) continue;
  clampTokens(m, 'main', m.tiles, m.tokens);
  for (const e of m.extraMaps ?? []) clampTokens(m, e.label, e.tiles, e.tokens);
}
console.log(`Token clamping: ${clampStats.moved} tokens moved inward (max ${r2(clampStats.maxMove)} px) ${JSON.stringify(clampStats.bySource)}`);

// --- key order for stable output -----------------------------------------------
const KEY_ORDER = [
  'id', 'source', 'code', 'title', 'author', 'difficulty', 'difficultyLabel', 'survivors', 'survivorNames',
  'durationMin', 'durationMax', 'materials', 'intro', 'objectives', 'objectivesOrdered', 'specialRules',
  'tiles', 'mapReady', 'tags', 'arc', 'tokens', 'tokensPartial', 'reference', 'mapLabel', 'extraMaps',
];
const ordered = missions.map((m) => {
  const o = {};
  for (const k of KEY_ORDER) if (m[k] !== undefined) o[k] = m[k];
  for (const k of Object.keys(m)) if (!(k in o)) o[k] = m[k];
  return o;
});

// Arc sanity
const arcs = {};
for (const m of ordered) if (m.arc) (arcs[m.arc.id] ??= []).push(m.arc.part);
for (const [a, parts] of Object.entries(arcs)) {
  const s = [...parts].sort((x, y) => x - y);
  if (s.some((p, i) => p !== i + 1)) note(a, 'warning', `arc parts not contiguous: ${s.join(',')}`);
}

const ts =
  `// GENERATED by scripts/missions/build-library.mjs — do not edit\n` +
  `import type { LibraryMission } from './missionLibrary/types';\n\n` +
  `export const MISSION_LIBRARY: LibraryMission[] = ${JSON.stringify(ordered, null, 2)};\n`;
fs.writeFileSync(OUT_TS, ts);

// ---------------------------------------------------------------------------
// review.md
// ---------------------------------------------------------------------------
const byId = new Map(ordered.map((m) => [m.id, m]));
const counts = {};
for (const m of ordered) {
  counts[m.source] ??= { total: 0, ready: 0 };
  counts[m.source].total++;
  if (m.mapReady) counts[m.source].ready++;
}
const lines = [];
lines.push('# Mission library review', '');
lines.push('Generated by `build-library.mjs` - do not edit by hand (fix via `overrides.json`).', '');
lines.push(`${ordered.length} missions, ${ordered.filter((m) => m.mapReady).length} map-ready.`, '');
lines.push('| source | missions | map-ready |', '|---|---|---|');
for (const [s, c] of Object.entries(counts)) lines.push(`| ${s} | ${c.total} | ${c.ready} |`);
lines.push('');

const section = (title, kind, intro) => {
  const items = reviewNotes.filter((n) => n.kind === kind);
  lines.push(`## ${title}`, '');
  if (intro) lines.push(intro, '');
  if (items.length === 0) lines.push('_none_', '');
  else {
    for (const n of items) lines.push(`- **${n.id}**${byId.has(n.id) ? ` (${byId.get(n.id).title})` : ''}: ${n.text}`);
    lines.push('');
  }
};
section('mapReady = false', 'unmapped', 'These missions are text-only in the generator (tiles with unknown names are dropped from `tiles`; no extra material ids are invented for them).');
section('Cross-check disagreements (kvm vs fanmade transcription)', 'crosscheck');
section('Warnings', 'warning');
section('Other notes', 'info');
section('Shortened texts (shortened.json)', 'shortened', 'Intro / objectives / rules condensed by hand so the mission fits one booklet page; raw/*.json keeps the original.');
section('Token clamping', 'clamp', 'Tokens whose rendered footprint stuck out of the map were shifted inward by the minimum amount (final pass, `clampTokens`; footprint math in `token-footprint.mjs`). main / extra map label, token, original x/y, shift.');
section('Text review (text-review.json)', 'text-review', 'Text corrected against the source sheet; full replacement values applied after shortened.json.');
section('De-hyphenation', 'dehyphen', 'Final text pass: PDF line-break hyphens and ligature gaps joined when the joined word occurs elsewhere in the corpus (see DEHYPHEN_ALLOW / DEHYPHEN_DENY / SPLIT_PAIRS in build-library.mjs).');
if (reviewNotes.some((n) => n.kind === 'review')) section('Mission reviews applied', 'review', 'Reconstructions from `scripts/missions/review/` that replaced tiles + tokens.');

lines.push('## Low-confidence tiles (map-ready missions, 0.5 <= confidence < 0.7)', '');
let anyLow = false;
for (const m of ordered) {
  const low = [...m.tiles, ...(m.extraMaps ?? []).flatMap((e) => e.tiles)].filter((t) => t.confidence < 0.7);
  if (m.mapReady && low.length) {
    anyLow = true;
    lines.push(`- **${m.id}** (${m.title}): ${low.map((t) => `${t.tileName}@${t.confidence}`).join(', ')}`);
  }
}
if (!anyLow) lines.push('_none_');
lines.push('');

lines.push('## Text clean-up applied', '');
lines.push(`Plus ${cosmeticFixes} cosmetic fixes (straight -> typographic apostrophes, "Hush !" -> "Hush!", whitespace).`, '');
if (fixLog.length === 0) lines.push('_none_');
for (const f of fixLog) {
  const a = f.from.length > 90 ? f.from.slice(0, 90) + '...' : f.from;
  const b = f.to.length > 90 ? f.to.slice(0, 90) + '...' : f.to;
  lines.push(`- ${f.id} ${f.field}: \`${a.replace(/\n/g, ' ')}\` -> \`${b.replace(/\n/g, ' ')}\``);
}
lines.push('');
fs.writeFileSync(OUT_REVIEW, lines.join('\n'));

console.log(`Wrote ${ordered.length} missions to ${path.relative(process.cwd(), OUT_TS)}`);
for (const [s, c] of Object.entries(counts)) console.log(`  ${s}: ${c.total} (map-ready ${c.ready})`);
