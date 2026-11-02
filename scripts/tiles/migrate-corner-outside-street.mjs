// One-off, idempotent: the region outside the kerb of every closed-round corner is pavement, so it is a STREET zone (merged into
// an adjacent street zone when they share an edge run, otherwise left alone on the tile edge; never part of the bend zone).
//   node scripts/tiles/migrate-corner-outside-street.mjs [--dry] [faces...]
// Touches scripts/tiles/proposals/*.json only (never reviews/); a changed face gets revision + 1 and a note sentence.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cornerPoint, mergeCornerOutside } from '../../src/data/tileAnnotations/corners.ts';
import { flatPoly } from '../../src/data/tileAnnotations/arc.ts';
import { pointInPoly } from '../../src/data/tileAnnotations/geometry.ts';
import { validateFace } from '../../src/data/tileAnnotations/validate.ts';
import { deriveDoorwayKind } from '../../src/data/tileAnnotations/doorways.ts';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, 'proposals');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const only = args.filter((x) => !x.startsWith('--'));

for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const face = file.replace(/\.json$/, '');
  if (only.length && !only.includes(face)) continue;
  const a = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const corners = (a.corners ?? []).filter((c) => c.kind === 'closed-round');
  if (!corners.length) continue;
  const lines = [];
  let changed = false;
  for (const c of corners) {
    // the zone just outside the kerb: the one covering the point diagonally outside it (the validator's probe), not the bend zone
    const [cx, cy] = cornerPoint(c.corner);
    const d = c.radius * Math.SQRT1_2 * 1.12;
    const probe = [cx === 0 ? d : 1 - d, cy === 0 ? d : 1 - d];
    const out = a.zones.find((z) => z.id !== c.zone && pointInPoly(probe, flatPoly(z)));
    if (!out) {
      lines.push(`${face} ${c.id}: no other zone outside the kerb (already merged into the bend?)`);
      continue;
    }
    if (out.kind !== 'street' && out.kind !== 'open') {
      lines.push(`${face} ${c.id}: zone outside the kerb ${out.id} is ${out.kind}, NOT converted (check by hand)`);
      continue;
    }
    if (out.kind === 'street') {
      lines.push(`${face} ${c.id}: ${out.id} already street, skipped`);
      continue;
    }
    const wasKind = out.kind;
    const oldId = out.id;
    out.kind = 'street';
    out.note = `Outside the kerb of corner ${c.id}: pavement / sidewalk up to the buildings (street, but not part of the bend zone).`;
    const m = mergeCornerOutside(a, oldId);
    changed = true;
    a.notes += ` Revision ${a.revision + 1}: the region outside the kerb of corner ${c.id} (was ${wasKind} zone ${oldId}) is street (pavement): ${m.mergedInto ? `merged into the street zone ${m.mergedInto}` : `left as its own street zone ${m.id} on the tile edge`}${m.dropped.length ? `; doorway(s) ${m.dropped.join(', ')} dropped (they would connect a zone to itself)` : ''}; the bend zone ${c.zone} stays separate.`;
    lines.push(`${face} ${c.id}: ${oldId} (${wasKind}) -> street, ${m.mergedInto ? `MERGED into ${m.mergedInto}` : 'left alone'}${m.dropped.length ? `, DROPPED doorways ${m.dropped.join(',')}` : ''}`);
  }
  if (changed) {
    a.revision += 1;
    // doorway kinds must still match their zones (exterior stays exterior: street is outside)
    for (const d of a.doorways) {
      const zs = d.zones.map((id) => (id ? a.zones.find((z) => z.id === id) : null));
      if (d.zones[1] !== null && zs[0] && zs[1]) {
        const dk = deriveDoorwayKind(zs[0].kind, zs[1].kind);
        if (dk && dk.kind && dk.kind !== d.kind) lines.push(`  ! ${face} ${d.id}: kind ${d.kind} but derived ${dk.kind}`);
      }
    }
    const r = validateFace(a);
    if (r.errors.length) lines.push(`  ! ${face} ERRORS: ${r.errors.map((e) => e.message).join('; ')}`);
    if (!dry && !r.errors.length) writeFileSync(join(dir, file), JSON.stringify(a, null, 1) + '\n');
  }
  console.log(lines.join('\n') + (changed ? `\n  -> revision ${a.revision}${dry ? ' (dry run)' : ''}` : ''));
}
