// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleReviewRequest, reviewMiddleware, validId } from './reviewApi';

let repo: string;
beforeAll(() => {
  repo = fs.mkdtempSync(path.join(os.tmpdir(), 'review-api-'));
  fs.mkdirSync(path.join(repo, 'scripts', 'missions', 'review', 'proposals'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'scripts', 'missions', 'review', 'proposals', 'wm-01.json'), '{}');
  // a file outside the reviews folder that traversal would hit
  fs.writeFileSync(path.join(repo, 'secret.json'), 'keep');
});
afterAll(() => fs.rmSync(repo, { recursive: true, force: true }));

const tileReview = (face: string) => JSON.stringify({ schema: 'tile-review/1', face, status: 'reviewed', annotation: {} });

describe('review API', () => {
  const ctx = () => ({ repo });

  it('allow-lists ids: known faces and missions with a proposal only', () => {
    expect(validId(ctx(), 'tiles', '9R')).toBe(true);
    expect(validId(ctx(), 'tiles', 'classic-base-2C')).toBe(true);
    for (const bad of ['', '..', '../9R', '9R/..', '..\\9R', '9R.json', 'classic-base-2C/../x', '99R', 'C:\\x', '9R%2f..']) expect(validId(ctx(), 'tiles', bad), bad).toBe(false);
    expect(validId(ctx(), 'missions', 'wm-01')).toBe(true);
    for (const bad of ['wm-02', '../secret', '..', 'wm-01/../../x', 'WM-01']) expect(validId(ctx(), 'missions', bad), bad).toBe(false);
  });

  it('rejects traversal in the URL, wrong bodies and wrong methods; writes nothing', () => {
    const post = (url: string, body: string | null) => handleReviewRequest(ctx(), 'POST', url, body).status;
    expect(post('/tiles/..%2f..%2fsecret', tileReview('9R'))).toBe(400);
    expect(post('/tiles/../secret', tileReview('9R'))).toBe(404);
    expect(post('/tiles/9R', tileReview('10R'))).toBe(400); // body names another face
    expect(post('/tiles/9R', '{"schema":"mission-review/1","missionId":"9R"}')).toBe(400);
    expect(post('/tiles/9R', 'not json')).toBe(400);
    expect(post('/tiles/9R', null)).toBe(413);
    expect(post('/tiles/9R', ' '.repeat(5 * 1024 * 1024))).toBe(413);
    expect(handleReviewRequest(ctx(), 'PUT', '/tiles/9R', null).status).toBe(405);
    expect(fs.existsSync(path.join(repo, 'scripts', 'tiles', 'reviews'))).toBe(false);
    expect(fs.readFileSync(path.join(repo, 'secret.json'), 'utf8')).toBe('keep');
  });

  it('round-trips: POST writes pretty JSON atomically, GET lists it', () => {
    const r = handleReviewRequest(ctx(), 'POST', '/tiles/classic-base-2C', tileReview('classic-base-2C'));
    expect(r.status).toBe(200);
    expect((r.body as { path: string }).path).toBe('scripts/tiles/reviews/classic-base-2C.json');
    const file = path.join(repo, 'scripts', 'tiles', 'reviews', 'classic-base-2C.json');
    expect(fs.readFileSync(file, 'utf8')).toContain('\n "schema"');
    expect(fs.readdirSync(path.dirname(file)).filter((f) => f.includes('.tmp'))).toEqual([]);
    // overwrite
    handleReviewRequest(ctx(), 'POST', '/tiles/classic-base-2C', JSON.stringify({ schema: 'tile-review/1', face: 'classic-base-2C', status: 'approved' }));
    const list = handleReviewRequest(ctx(), 'GET', '/tiles', null).body as { reviews: Record<string, { status: string }> };
    expect(Object.keys(list.reviews)).toEqual(['classic-base-2C']);
    expect(list.reviews['classic-base-2C'].status).toBe('approved');

    const m = handleReviewRequest(ctx(), 'POST', '/missions/wm-01', JSON.stringify({ schema: 'mission-review/1', missionId: 'wm-01' }));
    expect(m.status).toBe(200);
    expect(fs.existsSync(path.join(repo, 'scripts', 'missions', 'review', 'reviews', 'wm-01.json'))).toBe(true);
    const ml = handleReviewRequest(ctx(), 'GET', '/missions', null).body as { reviews: Record<string, unknown> };
    expect(Object.keys(ml.reviews)).toEqual(['wm-01']);
  });

  describe('DELETE', () => {
    const dir = (...p: string[]) => path.join(repo, ...p);
    const seed = () => {
      fs.mkdirSync(dir('scripts', 'tiles', 'reviews', 'sub'), { recursive: true });
      for (const f of ['1R.json', '2R.json', 'classic-base-2C.json', '.gitkeep', 'notes.txt', 'sub/3R.json', '.hidden.json']) fs.writeFileSync(dir('scripts', 'tiles', 'reviews', f), 'x');
      fs.mkdirSync(dir('scripts', 'missions', 'review', 'reviews'), { recursive: true });
      fs.writeFileSync(dir('scripts', 'missions', 'review', 'reviews', 'wm-01.json'), 'x');
      fs.writeFileSync(dir('scripts', 'missions', 'review', 'reviews', '.gitkeep'), '');
    };
    const left = (...p: string[]) => fs.readdirSync(dir(...p)).sort();

    it('deletes only *.json directly in the mode folder; keeps .gitkeep, other files, subfolders and the other mode', () => {
      seed();
      const r = handleReviewRequest(ctx(), 'DELETE', '/tiles', null);
      expect(r.status).toBe(200);
      expect((r.body as { deleted: number }).deleted).toBe(3);
      expect(left('scripts', 'tiles', 'reviews')).toEqual(['.gitkeep', '.hidden.json', 'notes.txt', 'sub']);
      expect(fs.existsSync(dir('scripts', 'tiles', 'reviews', 'sub', '3R.json'))).toBe(true);
      expect(left('scripts', 'missions', 'review', 'reviews')).toEqual(['.gitkeep', 'wm-01.json']);
      expect(fs.readFileSync(dir('secret.json'), 'utf8')).toBe('keep');
      expect((handleReviewRequest(ctx(), 'DELETE', '/missions', null).body as { deleted: number }).deleted).toBe(1);
      expect(left('scripts', 'missions', 'review', 'reviews')).toEqual(['.gitkeep']);
      // nothing left: idempotent
      expect((handleReviewRequest(ctx(), 'DELETE', '/missions', null).body as { deleted: number }).deleted).toBe(0);
    });

    it('deletes one review by id (allow-listed), and reports 0 when there is none', () => {
      seed();
      expect((handleReviewRequest(ctx(), 'DELETE', '/tiles/1R', null).body as { deleted: number }).deleted).toBe(1);
      expect((handleReviewRequest(ctx(), 'DELETE', '/tiles/1R', null).body as { deleted: number }).deleted).toBe(0);
      expect(handleReviewRequest(ctx(), 'DELETE', '/tiles/..%2f..%2fsecret', null).status).toBe(400);
      expect(handleReviewRequest(ctx(), 'DELETE', '/tiles/notes', null).status).toBe(400);
      expect(handleReviewRequest(ctx(), 'DELETE', '/missions/wm-99', null).status).toBe(400);
      expect(left('scripts', 'tiles', 'reviews')).toContain('2R.json');
      expect(left('scripts', 'tiles', 'reviews')).toContain('.gitkeep');
      expect(fs.readFileSync(dir('secret.json'), 'utf8')).toBe('keep');
    });

    it('middleware: cross-origin and header-less deletes are refused, nothing is removed', () => {
      seed();
      const mw = reviewMiddleware(ctx());
      const res = (headers: Record<string, string>) => {
        let code = 0;
        mw(
          { method: 'DELETE', url: '/tiles', headers, on() {} },
          { set statusCode(v: number) { code = v; }, get statusCode() { return code; }, setHeader() {}, end() {} },
          () => {},
        );
        return code;
      };
      expect(res({ host: 'localhost:5180', origin: 'http://evil.example', 'x-annotator': 'reset' })).toBe(403);
      expect(res({ host: 'localhost:5180' })).toBe(403);
      expect(left('scripts', 'tiles', 'reviews')).toContain('1R.json');
      expect(res({ host: 'localhost:5180', origin: 'http://localhost:5180', 'x-annotator': 'reset' })).toBe(200);
      expect(left('scripts', 'tiles', 'reviews')).not.toContain('1R.json');
      expect(left('scripts', 'tiles', 'reviews')).toContain('.gitkeep');
    });
  });
});
