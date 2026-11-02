// Fold human tile reviews into the proposals ("make the review the new default").
//   node scripts/tiles/fold-reviews.mjs [--dry] [faces...]
//
// For every scripts/tiles/reviews/<face>.json that has a proposals/<face>.json:
//   * skip it when the review's annotation has the same content as the proposal and its proposalRevision is current;
//   * otherwise the proposal becomes the review's annotation (geometry, kinds, anchors, doorways, deletions and
//     additions kept exactly), status "proposed", revision + 1, and a sentence summarising the change is appended to
//     `notes`; the review is kept (status, comments, reviewedAt) but re-pointed at the new revision
//     (proposalRevision + annotation.revision) so the human does not lose their status.
// Idempotent: after a fold the annotation equals the proposal, so a second run does nothing.
//
// Rebase: a review whose proposalRevision is older than the proposal (the proposal was migrated after the human
// reviewed) keeps the human's edits but the automatic migrations are re-applied: border doorways on indoor zones
// become `interior`, and the `-out` zones of closed-round corners that the proposal made `street` become `street`.
//
// Small clean-ups (reported): border doorways within 0.01 of the tile border that the validator would reject are snapped onto it; a few face-specific
// repairs live in FIXUPS below (each only fires on the exact broken state it was written for).
//
// Never edits anything outside reviews/ and proposals/; never touches git. Back the folders up before running.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeFace, deriveDoorwayKind, isIndoorZone } from '../../src/data/tileAnnotations/doorways.ts';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const only = args.filter((a) => !a.startsWith('--'));
const J = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));
const writeJson = (file, obj) => writeFileSync(file, JSON.stringify(obj, null, 1) + '\n');
const r4 = (n) => Math.round(n * 1e4) / 1e4;

/** Face-specific repairs of broken user data. Each returns a list of report lines (empty = did not fire). */
const FIXUPS = {
  // 5V: the human drew wall-4 across the narrow hall (y 0.41, "missed one room of the 4") and a doorway door-11 in it,
  // but never split the zone: door-11 connected room-A to itself and was off the zone boundary. Split room-A at the wall.
  '5V'(a) {
    const d = a.doorways.find((x) => x.id === 'door-11');
    const A = a.zones.find((z) => z.id === 'room-A');
    if (!d || !A || d.zones[0] !== 'room-A' || d.zones[1] !== 'room-A') return [];
    if (a.zones.some((z) => z.id === 'room-D')) return [];
    const y = 0.411;
    // room-A = lower part (keeps the doors 5/6/8/9 and objective-1), new room-D = upper part (door-1, door-11).
    A.poly = [[0.3, y], [0.55, y], [0.55, 1], [0.3, 1]];
    a.zones.splice(a.zones.indexOf(A) + 1, 0, { id: 'room-D', kind: 'room', building: A.building, poly: [[0.3, 0], [0.55, 0], [0.55, y], [0.3, y]] });
    d.a = [0.4397, y]; d.b = [0.5127, y]; d.zones = ['room-D', 'room-A']; d.kind = 'interior';
    const d1 = a.doorways.find((x) => x.id === 'door-1');
    if (d1 && d1.zones[0] === 'room-A') d1.zones[0] = 'room-D';
    const w4 = a.walls.find((w) => w.id === 'wall-4');
    if (w4) w4.pts = [[0.3, y], [0.55, y]];
    if (!a.anchors.some((n) => n.id === 'objective-4')) a.anchors.push({ id: 'objective-4', kind: 'objective', at: [0.425, 0.2], zone: 'room-D' });
    return [`5V: split room-A at y=${y} (the human's wall-4) into room-A (lower) + new room-D (upper); door-11 now joins room-D|room-A on that boundary (a=[0.4397,${y}] b=[0.5127,${y}], was room-A|room-A and off the boundary); door-1 re-pointed to room-D; wall-4 snapped to the cut; objective-4 added in room-D`];
  },
  // 8V: door-1 (room-D|s12) was dragged 0.018 down and its end poked past the end of the shared boundary (y 0.57).
  '8V'(a) {
    const d = a.doorways.find((x) => x.id === 'door-1');
    if (!d || d.zones[0] !== 'room-D' || d.zones[1] !== 's12' || !(d.b[1] > 0.5701 && d.b[1] < 0.59)) return [];
    const was = J([d.a, d.b]);
    d.b = [d.b[0], 0.57];
    return [`8V: door-1 end clamped to the room-D|s12 boundary (was ${was}, now ${J([d.a, d.b])})`];
  },
};

function readDir(dir) {
  const res = {};
  if (!existsSync(dir)) return res;
  for (const f of readdirSync(dir)) if (f.endsWith('.json')) res[f.replace(/\.json$/, '')] = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  return res;
}

/** Content of an annotation without the bookkeeping fields. */
function content(a) {
  const c = clone(a);
  delete c.revision; delete c.status; delete c.notes;
  return c;
}

/** Re-apply the automatic migrations that happened to the proposal after the human reviewed it. */
function rebase(a, p, log) {
  const zk = new Map(a.zones.map((z) => [z.id, z.kind]));
  for (const d of a.doorways) {
    if (d.zones[1] !== null) continue;
    const pd = p.doorways.find((x) => x.id === d.id);
    const zone = zk.get(d.zones[0]);
    if (d.kind === 'exterior' && pd && pd.kind === 'interior' && isIndoorZone(zone) && deriveDoorwayKind(zone, null).kind === 'interior') {
      d.kind = 'interior';
      log.push(`rebase ${a.face}: border doorway ${d.id} exterior -> interior`);
    }
  }
  if ((a.corners || []).some((c) => c.kind === 'closed-round')) {
    for (const z of a.zones) {
      const pz = p.zones.find((x) => x.id === z.id);
      if (/-out$/.test(z.id) && z.kind === 'open' && pz && pz.kind === 'street') {
        z.kind = 'street';
        log.push(`rebase ${a.face}: closed-round corner outside zone ${z.id} open -> street`);
      }
    }
  }
}

/** Border doorways that the validator would reject (> 0.005 off the border, or outside the frame) are snapped onto it. */
function snapBorder(a, log) {
  for (const d of a.doorways) {
    if (d.zones[1] !== null) continue;
    for (const axis of [0, 1]) {
      for (const v of [0, 1]) {
        const off = (c) => Math.abs(c[axis] - v);
        const outside = (c) => c[axis] < 0 || c[axis] > 1;
        const near = off(d.a) <= 0.01 && off(d.b) <= 0.01;
        // only repair what the validator would reject: off the border by > 0.005, or outside the [0,1] frame
        if (near && (d.a[axis] !== v || d.b[axis] !== v) && (off(d.a) > 0.005 || off(d.b) > 0.005 || outside(d.a) || outside(d.b))) {
          const was = J([d.a, d.b]);
          d.a[axis] = v; d.b[axis] = v;
          log.push(`${a.face}: border doorway ${d.id} snapped onto the tile border (${was} -> ${J([d.a, d.b])})`);
        }
      }
    }
  }
}

const COLLECTIONS = ['zones', 'doorways', 'anchors', 'walls', 'corners'];
function summarize(p, a) {
  const parts = [];
  for (const k of COLLECTIONS) {
    const pm = new Map((p[k] || []).map((x) => [x.id, x])), am = new Map((a[k] || []).map((x) => [x.id, x]));
    const moved = [], added = [], removed = [];
    for (const [id, x] of am) (pm.has(id) ? (J(x) !== J(pm.get(id)) ? moved : []) : added).push(id);
    for (const id of pm.keys()) if (!am.has(id)) removed.push(id);
    const bits = [];
    if (moved.length) bits.push(`${k} adjusted: ${moved.join(', ')}`);
    if (added.length) bits.push(`${k} added: ${added.join(', ')}`);
    if (removed.length) bits.push(`${k} removed: ${removed.join(', ')}`);
    parts.push(...bits);
  }
  for (const k of Object.keys(a)) {
    if (COLLECTIONS.includes(k) || ['revision', 'status', 'notes'].includes(k)) continue;
    if (J(a[k]) !== J(p[k])) parts.push(`${k} changed`);
  }
  return parts.join('; ');
}

const proposals = readDir(join(here, 'proposals'));
const reviews = readDir(join(here, 'reviews'));
const report = [];
let folded = 0;

for (const face of Object.keys(reviews).sort((x, y) => parseInt(x) - parseInt(y) || x.localeCompare(y))) {
  if (only.length && !only.includes(face)) continue;
  const r = reviews[face];
  const p = proposals[face];
  if (!p) { report.push(`${face}: no proposal, left as is`); continue; }
  if (!r.annotation || r.schema !== 'tile-review/1') { report.push(`${face}: not a tile review, skipped`); continue; }
  const log = [];
  const stale = r.proposalRevision < p.revision;
  const a = normalizeFace(clone(r.annotation));
  const pn = normalizeFace(clone(p));
  if (stale) rebase(a, pn, log);
  snapBorder(a, log);
  if (FIXUPS[face]) log.push(...FIXUPS[face](a));
  const differs = J(content(a)) !== J(content(pn));
  if (!differs && !stale && J(content(r.annotation)) === J(content(a))) {
    report.push(`${face}: unchanged (review ${r.status}, matches proposal rev ${p.revision}) - nothing to fold`);
    continue;
  }
  const newRev = stale ? Math.max(p.revision, r.proposalRevision) + (differs ? 1 : 0) : p.revision + 1;
  const summary = differs ? summarize(pn, a) : 'no content change';
  const comment = (r.comment || '').trim();
  const note = `Revision ${newRev}: human review folded in as the new default (${summary}${log.length ? `; ${log.filter((l) => !l.startsWith('rebase')).length ? 'clean-ups: ' : ''}${log.join(' | ')}` : ''}).${comment ? ` Face comment kept for the next pass: "${comment}".` : ''}`;
  const np = { ...a, status: 'proposed', revision: newRev, notes: `${(pn.notes || '').trim()} ${note}`.trim() };
  const nr = clone(r);
  nr.proposalRevision = newRev;
  nr.annotation = { ...np, status: r.status };
  // refresh the `after` snapshot of items so they match the new default (verdicts and comments are kept)
  for (const it of nr.items || []) {
    if (!it.after) continue;
    const key = { zone: 'zones', doorway: 'doorways', anchor: 'anchors', wall: 'walls', corner: 'corners' }[it.type];
    const cur = key && (np[key] || []).find((x) => x.id === it.id);
    if (cur) it.after = clone(cur);
  }
  report.push(`${face}: FOLD rev ${p.revision} -> ${newRev} (review status ${r.status}${stale ? ', REBASED from rev ' + r.proposalRevision : ''}): ${summary}${log.length ? ' || ' + log.join(' | ') : ''}${comment ? ` || face comment: "${comment}"` : ''}`);
  folded++;
  if (!dry) {
    writeJson(join(here, 'proposals', `${face}.json`), np);
    writeJson(join(here, 'reviews', `${face}.json`), nr);
  }
}

for (const l of report) console.log(l);
console.log(`${dry ? '[dry run] would fold' : 'folded'} ${folded} face(s)`);
