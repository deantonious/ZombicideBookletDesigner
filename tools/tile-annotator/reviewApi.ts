/**
 * Dev-server API of the annotator: saves reviews straight into the repo so nobody has to export/download JSON.
 *   GET  /api/reviews/tiles           -> { reviews: { <face>: <FaceReview> } }
 *   POST /api/reviews/tiles/<face>    body = FaceReview   -> writes scripts/tiles/reviews/<face>.json
 *   GET  /api/reviews/missions        -> { reviews: { <id>: <MissionReview> } }
 *   POST /api/reviews/missions/<id>   body = MissionReview -> writes scripts/missions/review/reviews/<id>.json
 *   DELETE /api/reviews/<kind>/<id>   -> removes that one review file (ok when there is none)
 *   DELETE /api/reviews/<kind>        -> removes every `*.json` directly in the reviews folder (never `.gitkeep`, never a subfolder)
 * The pure `handleReviewRequest` is unit-tested (ids are allow-listed, nothing can leave the reviews folders);
 * `reviewMiddleware` is the thin connect adapter used by vite.config.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { isKnownFace } from '../../src/data/tileAnnotations/catalog.ts';

export type ReviewKind = 'tiles' | 'missions';
export const MAX_BODY = 4 * 1024 * 1024;

export interface ApiContext {
  repo: string;
}
export interface ApiResult {
  status: number;
  body: unknown;
}

const dirs = (ctx: ApiContext, kind: ReviewKind) =>
  kind === 'tiles'
    ? { reviews: path.join(ctx.repo, 'scripts', 'tiles', 'reviews'), rel: 'scripts/tiles/reviews', proposals: path.join(ctx.repo, 'scripts', 'tiles', 'proposals') }
    : {
        reviews: path.join(ctx.repo, 'scripts', 'missions', 'review', 'reviews'),
        rel: 'scripts/missions/review/reviews',
        proposals: path.join(ctx.repo, 'scripts', 'missions', 'review', 'proposals'),
      };

const MISSION_ID_RE = /^[a-z0-9][a-z0-9_-]{0,40}$/;

/** Strict allow-list: tiles = a face of the catalog, missions = an id that has a proposal file. */
export function validId(ctx: ApiContext, kind: ReviewKind, id: string): boolean {
  if (kind === 'tiles') return isKnownFace(id);
  if (!MISSION_ID_RE.test(id)) return false;
  return fs.existsSync(path.join(dirs(ctx, kind).proposals, `${id}.json`));
}

function writeAtomic(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* nothing to clean */
    }
    throw e;
  }
}

/** Deletes `*.json` regular files directly inside `dir` (no recursion, no symlinks, dotfiles such as `.gitkeep` untouched). */
function deleteReviewFiles(dir: string, only?: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const removed: string[] = [];
  for (const f of fs.readdirSync(dir)) {
    if (!/^[^/\\.][^/\\]*\.json$/.test(f) || (only !== undefined && f !== `${only}.json`)) continue;
    const file = path.join(dir, f);
    const st = fs.lstatSync(file);
    if (!st.isFile()) continue;
    fs.unlinkSync(file);
    removed.push(f.slice(0, -5));
  }
  return removed;
}

export function handleReviewRequest(ctx: ApiContext, method: string, urlPath: string, bodyText: string | null): ApiResult {
  const m = /^\/(tiles|missions)(?:\/([^/]*))?\/?$/.exec(urlPath);
  if (!m) return { status: 404, body: { error: 'unknown route' } };
  const kind = m[1] as ReviewKind;
  const d = dirs(ctx, kind);
  if (method === 'GET' && m[2] === undefined) {
    const reviews: Record<string, unknown> = {};
    if (fs.existsSync(d.reviews)) {
      for (const f of fs.readdirSync(d.reviews)) {
        if (!f.endsWith('.json')) continue;
        try {
          reviews[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(d.reviews, f), 'utf8'));
        } catch {
          /* unreadable file: skipped, the tool treats it as not saved */
        }
      }
    }
    return { status: 200, body: { reviews } };
  }
  if (method === 'POST' && m[2] !== undefined) {
    let id: string;
    try {
      id = decodeURIComponent(m[2]);
    } catch {
      return { status: 400, body: { error: 'bad id' } };
    }
    if (!validId(ctx, kind, id)) return { status: 400, body: { error: `unknown ${kind === 'tiles' ? 'face' : 'mission'} id` } };
    if (bodyText === null || Buffer.byteLength(bodyText) > MAX_BODY) return { status: 413, body: { error: 'body too large' } };
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(bodyText) as Record<string, unknown>;
    } catch {
      return { status: 400, body: { error: 'body is not JSON' } };
    }
    const schema = kind === 'tiles' ? 'tile-review/1' : 'mission-review/1';
    const own = kind === 'tiles' ? json?.face : json?.missionId;
    if (!json || typeof json !== 'object' || json.schema !== schema || own !== id) {
      return { status: 400, body: { error: `body must be a ${schema} document for "${id}"` } };
    }
    const file = path.resolve(d.reviews, `${id}.json`);
    if (path.dirname(file) !== path.resolve(d.reviews)) return { status: 400, body: { error: 'bad path' } };
    writeAtomic(file, JSON.stringify(json, null, 1) + '\n');
    return { status: 200, body: { ok: true, path: `${d.rel}/${id}.json`, savedAt: new Date().toISOString() } };
  }
  if (method === 'DELETE') {
    if (m[2] === undefined) {
      const deleted = deleteReviewFiles(d.reviews);
      return { status: 200, body: { ok: true, deleted: deleted.length, ids: deleted } };
    }
    let id: string;
    try {
      id = decodeURIComponent(m[2]);
    } catch {
      return { status: 400, body: { error: 'bad id' } };
    }
    if (!validId(ctx, kind, id)) return { status: 400, body: { error: `unknown ${kind === 'tiles' ? 'face' : 'mission'} id` } };
    const deleted = deleteReviewFiles(d.reviews, id);
    return { status: 200, body: { ok: true, deleted: deleted.length, ids: deleted } };
  }
  return { status: 405, body: { error: 'method not allowed' } };
}

interface Req {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  on(ev: string, fn: (...a: never[]) => void): void;
}
interface Res {
  statusCode: number;
  setHeader(k: string, v: string): void;
  end(s?: string): void;
}

const crossOrigin = (origin: string, host: string | undefined) => {
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
};

/** Connect middleware for `server.middlewares.use('/api/reviews', ...)` (the route prefix is already stripped). */
export function reviewMiddleware(ctx: ApiContext) {
  return (req: Req, res: Res, next: () => void) => {
    const send = (r: ApiResult) => {
      res.statusCode = r.status;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(r.body));
    };
    const urlPath = (req.url ?? '').split('?')[0];
    if (!/^\/(tiles|missions)/.test(urlPath)) return next();
    if (req.method === 'DELETE') {
      // Same checks as POST; the custom header cannot be sent cross-origin without a CORS preflight (which this server never grants).
      const origin = req.headers.origin;
      if (origin && crossOrigin(String(origin), String(req.headers.host))) return send({ status: 403, body: { error: 'cross-origin' } });
      if (req.headers['x-annotator'] !== 'reset') return send({ status: 403, body: { error: 'missing X-Annotator header' } });
    }
    if (req.method === 'POST') {
      // Same-origin only: a web page on another origin must not be able to write into the repo.
      const origin = req.headers.origin;
      if (origin && crossOrigin(String(origin), String(req.headers.host))) return send({ status: 403, body: { error: 'cross-origin' } });
      if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) return send({ status: 415, body: { error: 'content-type must be application/json' } });
      const chunks: Buffer[] = [];
      let size = 0;
      let over = false;
      req.on('data', ((c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) over = true;
        else chunks.push(c);
      }) as never);
      req.on('end', (() => {
        try {
          send(handleReviewRequest(ctx, 'POST', urlPath, over ? null : Buffer.concat(chunks).toString('utf8')));
        } catch (e) {
          send({ status: 500, body: { error: String(e) } });
        }
      }) as never);
      return;
    }
    try {
      send(handleReviewRequest(ctx, req.method ?? 'GET', urlPath, null));
    } catch (e) {
      send({ status: 500, body: { error: String(e) } });
    }
  };
}
