// Rendered footprint of a library token in world units (128 per tile). Mirrors how the app draws a PlacedToken:
// useFabricCanvas.ts (Fabric image, origin centre, scaleX/Y = token.scale, angle clockwise) and the booklet's MapDiagramView
// (<img> at natural size inside `translate(-50%,-50%) rotate(r) scale(s)`): size = image natural size x scale, centred on
// token.x/y. scale = token.scale ?? defaultTokenScale(name) (assetManifest.ts, re-read here because plain Node cannot import it).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const IMAGES = path.join(ROOT, 'public', 'images');
const FOLDERS = ['tokens', 'objectives', 'survivors', 'zombies'];

let defaults = null;
function loadDefaults() {
  const am = fs.readFileSync(path.join(ROOT, 'src', 'data', 'assetManifest.ts'), 'utf8');
  const overrides = {};
  const block = /const TOKEN_SCALE_OVERRIDES[^{]*\{([\s\S]*?)\n\};/.exec(am)?.[1] ?? '';
  for (const m of block.matchAll(/^\s*(?:'([^']+)'|([A-Za-z_]+)):\s*([0-9.]+)/gm)) overrides[m[1] ?? m[2]] = Number(m[3]);
  const gm = fs.readFileSync(path.join(ROOT, 'src', 'data', 'gameManifest.generated.ts'), 'utf8');
  const start = gm.indexOf('GENERATED_TOKENS');
  const generated = {};
  for (const m of gm.slice(start).matchAll(/"id":\s*"([^"]+)"[\s\S]*?"scale":\s*([0-9.]+)/g)) generated[m[1]] = Number(m[2]);
  defaults = { overrides, generated };
}
/** assetManifest.ts defaultTokenScale(). */
export function defaultTokenScale(name) {
  if (!defaults) loadDefaults();
  if (name in defaults.overrides) return defaults.overrides[name];
  if (name in defaults.generated) return defaults.generated[name];
  if (name.startsWith('Car-')) return 0.35;
  if (name.startsWith('ObjectiveCard')) return 0.4;
  if (name.startsWith('Zombie-')) return 0.55;
  return 0.7;
}

const sizeCache = new Map();
/** Natural [w, h] of the token art (PNG header), or null when the file is missing. */
export function tokenImageSize(name) {
  if (sizeCache.has(name)) return sizeCache.get(name);
  let size = null;
  for (const d of FOLDERS) {
    const f = path.join(IMAGES, d, `${name}.png`);
    if (!fs.existsSync(f)) continue;
    const b = fs.readFileSync(f);
    size = [b.readUInt32BE(16), b.readUInt32BE(20)];
    break;
  }
  sizeCache.set(name, size);
  return size;
}

/** Half extents [hw, hh] of the rotated axis-aligned bounding box of the token (world units), or null if unknown art. */
export function tokenHalfExtents(tok) {
  const size = tokenImageSize(tok.tokenName);
  if (!size) return null;
  const s = tok.scale ?? defaultTokenScale(tok.tokenName);
  const w = size[0] * s;
  const h = size[1] * s;
  const a = ((tok.rotation ?? 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(a));
  const sn = Math.abs(Math.sin(a));
  return [(w * c + h * sn) / 2, (w * sn + h * c) / 2];
}
