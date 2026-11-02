// Add the closed round street corners (kerb arcs) to the 2E proposals: a `corners[]` item plus the street zone shaped into
// the quarter disc (curved kerb edge) and the region outside the kerb as a `street` zone (pavement), merged into an adjacent street zone or left alone. Data table below, read off the art.
//   node scripts/tiles/seed-corners.mjs [faces...]    (idempotent: a face that already has the corner is skipped)
// A face with a saved human review is based on the review's annotation (the human's data is ground truth, see AGENT.md) and
// its revision is bumped so the new proposal supersedes the review.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flatPoly } from '../../src/data/tileAnnotations/arc.ts';
import { cornerPoint, makeCorner, shapeCorner } from '../../src/data/tileAnnotations/corners.ts';
import { pointInPoly } from '../../src/data/tileAnnotations/geometry.ts';
import { validateFace } from '../../src/data/tileAnnotations/validate.ts';

const here = dirname(fileURLToPath(import.meta.url));

// radius = outer edge of the kerb stones, in tile units; `kerb` = stone band width.
export const CORNERS = [
  { face: '1R', corner: 'bl', radius: 0.22, kerb: 0.02, art: 'hi-res' },
  { face: '2R', corner: 'bl', radius: 0.22, kerb: 0.02, art: 'hi-res' },
  { face: '7V', corner: 'br', radius: 0.215, kerb: 0.02, art: 'hi-res' },
  { face: '9V', corner: 'bl', radius: 0.215, kerb: 0.02, art: 'hi-res' },
  { face: '25R', corner: 'tl', radius: 0.21, kerb: 0.02, art: 'in-app 250px' },
  { face: '35V', corner: 'tr', radius: 0.21, kerb: 0.02, art: 'in-app 250px' },
];

const only = process.argv.slice(2);
for (const c of CORNERS) {
  if (only.length && !only.includes(c.face)) continue;
  const pPath = join(here, 'proposals', `${c.face}.json`);
  const rPath = join(here, 'reviews', `${c.face}.json`);
  const proposal = JSON.parse(readFileSync(pPath, 'utf8'));
  if ((proposal.corners ?? []).some((x) => x.corner === c.corner)) {
    console.log(`${c.face}: already has the ${c.corner} corner, skipped`);
    continue;
  }
  let base = proposal;
  let from = 'the proposal';
  if (existsSync(rPath)) {
    const r = JSON.parse(readFileSync(rPath, 'utf8'));
    if (r.proposalRevision >= proposal.revision) {
      base = { ...r.annotation, revision: proposal.revision };
      from = `the human review (reviewed ${r.reviewedAt})`;
    }
  }
  const a = JSON.parse(JSON.stringify(base));
  a.status = 'proposed';
  a.revision = proposal.revision + 1;
  // the street zone covering the corner
  const [cx, cy] = cornerPoint(c.corner);
  const probe = [cx === 0 ? 0.03 : 0.97, cy === 0 ? 0.03 : 0.97];
  const z = a.zones.find((q) => q.kind === 'street' && pointInPoly(probe, flatPoly(q)));
  if (!z) throw new Error(`${c.face}: no street zone at the ${c.corner} corner`);
  const corner = { ...makeCorner('corner-1', c.corner, c.radius, z.id), kerb: c.kerb };
  const res = shapeCorner(a, corner);
  if (!res.ok) throw new Error(`${c.face}: ${res.message}`);
  a.corners = [...(a.corners ?? []), corner];
  a.notes += ` Revision ${a.revision}: closed round street corner (${c.corner}, radius ${c.radius}, read from the ${c.art} art; based on ${from}): the street zone ${z.id} is now the quarter disc with a curved kerb edge and the region outside the kerb is pavement, i.e. street (${res.mergedInto ? `merged into the street zone ${res.outZone}` : `its own street zone ${res.outZone}`}); it is never part of the bend zone; the two edges' connectors stay street along the whole bend and the pavement strip beyond it (it meets the neighbour's sidewalk, which is street).`;
  // a human-moved street-mouth can sit a hair off the tile border (invalid): snap it back, keeping its position along the edge
  for (const an of a.anchors) {
    if (an.kind !== 'street-mouth') continue;
    for (const k of [0, 1]) {
      if (an.at[k] > 0 && an.at[k] < 0.02) an.at[k] = 0;
      if (an.at[k] < 1 && an.at[k] > 0.98) an.at[k] = 1;
    }
  }
  const v = validateFace(a);
  if (v.errors.length) throw new Error(`${c.face}: ${v.errors.map((e) => e.message).join('; ')}`);
  writeFileSync(pPath, JSON.stringify(a, null, 1) + '\n');
  console.log(`${c.face}: corner ${c.corner} r=${c.radius} -> rev ${a.revision}; warnings: ${v.warnings.map((w) => w.message).join('; ') || 'none'}`);
}
