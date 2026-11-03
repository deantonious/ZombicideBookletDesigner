import { describe, expect, it } from 'vitest';
import { TILE_NAMES, TOKEN_NAMES, tileExpansion } from '../assetManifest';
import { MISSION_LIBRARY } from '../missionLibrary.generated';
import { applyMissionReviews, resolveMission, type MergeableMission } from './merge';
import { buildMissionReview, verdicts, workFromMissionReview } from './review';
import type { MissionAnnotation, MissionReview } from './types';
import { validateMission } from './validate';

const proposalFiles = import.meta.glob<MissionAnnotation>('../../../scripts/missions/review/proposals/*.json', { eager: true, import: 'default' });
const reviewFiles = import.meta.glob<MissionReview>('../../../scripts/missions/review/reviews/*.json', { eager: true, import: 'default' });
const opt = { tileNames: new Set(TILE_NAMES), tokenNames: new Set(TOKEN_NAMES) };
const ORDER = ['base', 'zc', 'fh', 'rio', 'pariz', 'cbe2'];

const annotation = (over: Partial<MissionAnnotation> = {}): MissionAnnotation => ({
  schemaVersion: 1,
  missionId: 'wm-99',
  title: 'T',
  status: 'proposed',
  revision: 1,
  confidence: 'low',
  notes: '',
  tiles: [
    { id: 'tile-1', tileName: '1R', gridX: 0, gridY: 0, rotation: 0 },
    { id: 'tile-2', tileName: '2V', gridX: 1, gridY: 0, rotation: 90 },
  ],
  tokens: [{ id: 'token-1', tokenName: 'Spawn-Red', x: 64, y: 64, rotation: 0 }],
  images: [],
  ...over,
});
const review = (a: MissionAnnotation, status: MissionReview['status'], proposalRevision = 1): MissionReview => ({
  schema: 'mission-review/1',
  missionId: a.missionId,
  proposalRevision,
  reviewedAt: 'x',
  status,
  comment: '',
  items: [],
  annotation: { ...a, status },
});
const mission = (): MergeableMission => ({
  id: 'wm-99',
  tiles: [{ tileName: '9R', gridX: 0, gridY: 0, rotation: 0, confidence: 0.6 }],
  materials: ['base'],
  mapReady: false,
  tokens: [{ tokenName: 'Exit', x: 10, y: 10, rotation: 0, confidence: 0.9 }],
  tokensPartial: true,
});
const merge = (m: MergeableMission, p: MissionAnnotation | undefined, r: MissionReview | undefined, accept?: ('approved' | 'reviewed')[]) =>
  applyMissionReviews([m], p ? { [p.missionId]: p } : {}, r ? { [r.missionId]: r } : {}, { ...opt, tileExpansion, expansionOrder: ORDER, accept });

describe('validateMission', () => {
  it('accepts a good reconstruction, including half-cell offsets', () => {
    expect(validateMission(annotation(), opt).filter((i) => i.severity === 'error')).toEqual([]);
    const half = annotation({ tiles: [{ id: 'a', tileName: '1R', gridX: 0, gridY: 0, rotation: 0 }, { id: 'b', tileName: '2R', gridX: 1, gridY: 0.5, rotation: 0 }] });
    expect(validateMission(half, opt).filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('reports unknown tiles/tokens, bad rotation, off-grid, overlap, duplicate ids', () => {
    const bad = annotation({
      tiles: [
        { id: 'a', tileName: '99R', gridX: 0, gridY: 0, rotation: 0 },
        { id: 'a', tileName: '1R', gridX: 0.5, gridY: 0, rotation: 45 as 0 },
        { id: 'c', tileName: '2R', gridX: 0.3, gridY: 0, rotation: 0 },
      ],
      tokens: [{ id: 'k', tokenName: 'Nope', x: 1, y: 1, rotation: 0 }],
    });
    const msgs = validateMission(bad, opt).filter((i) => i.severity === 'error').map((i) => i.message).join('|');
    for (const part of ['unknown tile 99R', 'duplicate id a', 'rotation 45', 'multiple of 0.5', 'overlap', 'unknown token Nope']) expect(msgs).toContain(part);
  });
  it('warns about a token outside every tile', () => {
    const a = annotation({ tokens: [{ id: 'k', tokenName: 'Exit', x: 900, y: 900, rotation: 0 }] });
    expect(validateMission(a, opt).some((i) => i.severity === 'warning' && /outside/.test(i.message))).toBe(true);
  });
});

describe('review round trip', () => {
  it('records modified / added / deleted / accepted and restores the work', () => {
    const base = annotation();
    const cur = annotation({
      tiles: [{ ...base.tiles[0], rotation: 180 }],
      tokens: [base.tokens[0], { id: 'token-2', tokenName: 'Exit', x: 70, y: 70, rotation: 0 }],
    });
    const v = Object.fromEntries(verdicts(base, cur, { accepted: ['token-1'], itemComments: { 'tile-2': 'wrong' } }).map((i) => [i.id, i.verdict]));
    expect(v).toEqual({ 'tile-1': 'modified', 'token-1': 'accepted', 'token-2': 'added', 'tile-2': 'deleted' });
    const r = buildMissionReview(base, { annotation: { ...cur, status: 'reviewed' }, baseRevision: 1, comment: 'hi', itemComments: { 'tile-2': 'wrong' }, accepted: ['token-1'], touched: true }, 'now');
    expect(r.items.map((i) => i.id).sort()).toEqual(['tile-1', 'tile-2', 'token-1', 'token-2']);
    const w = workFromMissionReview(r);
    expect(w.comment).toBe('hi');
    expect(w.itemComments['tile-2']).toBe('wrong');
    expect(w.accepted).toEqual(['token-1']);
    expect(w.annotation.status).toBe('reviewed');
  });
});

describe('resolveMission / applyMissionReviews precedence', () => {
  it('an approved review replaces tiles and tokens, makes the mission map-ready and re-derives materials', () => {
    const p = annotation();
    const edited = annotation({ tiles: [...p.tiles, { id: 'tile-3', tileName: '12R', gridX: 2, gridY: 0, rotation: 270 }], tokens: [{ id: 'k', tokenName: 'Objective-Blue', x: 200, y: 64, rotation: 370 }] });
    const m = mission();
    const res = merge(m, p, review(edited, 'approved'));
    expect(res.applied).toEqual(['wm-99']);
    expect(m.tiles.map((t) => t.tileName)).toEqual(['1R', '2V', '12R']);
    expect(m.tiles.every((t) => t.confidence === 1)).toBe(true);
    expect(m.tokens).toEqual([{ tokenName: 'Objective-Blue', x: 200, y: 64, rotation: 10, confidence: 1 }]);
    expect(m.tokensPartial).toBe(false);
    expect(m.mapReady).toBe(true);
    expect(m.materials).toEqual(['base', 'zc']);
  });
  it('an approved proposal alone is applied too, unapproved ones are not', () => {
    const m = mission();
    expect(merge(m, annotation({ status: 'approved' }), undefined).applied).toEqual(['wm-99']);
    for (const status of ['proposed', 'reviewed', 'changes-requested'] as const) {
      const m2 = mission();
      const before = JSON.stringify(m2);
      expect(merge(m2, annotation(), review(annotation(), status)).applied).toEqual([]);
      expect(JSON.stringify(m2)).toBe(before);
    }
  });
  it('reviewed is applied only when asked for', () => {
    const m = mission();
    expect(merge(m, annotation(), review(annotation(), 'reviewed'), ['approved', 'reviewed']).applied).toEqual(['wm-99']);
  });
  it('a stale review (proposal revised afterwards) is ignored in favour of the proposal', () => {
    const p = annotation({ revision: 2 });
    const r = review(annotation(), 'approved', 1);
    expect(resolveMission(p, r)?.source).toBe('proposal');
    const m = mission();
    const res = merge(m, p, r);
    expect(res.applied).toEqual([]);
    expect(res.problems.some((x) => /stale/.test(x.message))).toBe(true);
    expect(m.mapReady).toBe(false);
  });
  it('an invalid approved reconstruction is reported and leaves the mission alone', () => {
    const bad = annotation({ tiles: [{ id: 'a', tileName: '1R', gridX: 0, gridY: 0, rotation: 0 }, { id: 'b', tileName: '2R', gridX: 0, gridY: 0, rotation: 0 }] });
    const m = mission();
    const before = JSON.stringify(m);
    const res = merge(m, bad, review(bad, 'approved'));
    expect(res.applied).toEqual([]);
    expect(res.problems.some((x) => x.severity === 'error')).toBe(true);
    expect(JSON.stringify(m)).toBe(before);
  });
  it('tokens outside every tile are dropped, and an empty token list removes the old detections', () => {
    const a = annotation({ tokens: [{ id: 'k', tokenName: 'Exit', x: 5000, y: 5000, rotation: 0 }] });
    const m = mission();
    const res = merge(m, a, review(a, 'approved'));
    expect(m.tokens).toBeUndefined();
    expect(res.problems.some((x) => /dropped/.test(x.message))).toBe(true);
  });
});

describe('committed proposals and reviews', () => {
  const lib = new Map(MISSION_LIBRARY.map((m) => [m.id, m]));
  it('cover every library mission and validate without errors', () => {
    const proposals = Object.entries(proposalFiles).map(([p, v]) => [p.replace(/^.*\/(.+)\.json$/, '$1'), v] as const);
    // adapted missions (source 'udo') carry their own verified map data (scripts/missions/adapted) and have no review proposal
    expect(proposals.length).toBe(MISSION_LIBRARY.filter((m) => m.source !== 'udo' && m.source !== 'classic').length);
    for (const [id, a] of proposals) {
      expect(a.missionId, id).toBe(id);
      expect(lib.has(id), id).toBe(true);
      const errs = validateMission(a, opt).filter((i) => i.severity === 'error');
      expect(errs, `${id}: ${errs.map((e) => e.message).join('; ')}`).toEqual([]);
    }
  });
  it('reviews (if any) are well-formed', () => {
    for (const [p, r] of Object.entries(reviewFiles)) {
      expect(r.schema, p).toBe('mission-review/1');
      expect(validateMission(r.annotation, opt).filter((i) => i.severity === 'error'), p).toEqual([]);
    }
  });
});
