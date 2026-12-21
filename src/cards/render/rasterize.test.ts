// @ts-expect-error Node-only test; tsconfig.app.json has no node types
import fs from 'node:fs';
// @ts-expect-error Node-only test; tsconfig.app.json has no node types
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CARD_FONT_SPECS } from './rasterize';

interface ParsedFontFace {
  family: string;
  path: string;
  weight: string;
  style: string;
  stretch: string;
}

function parseFontsCss(css: string): ParsedFontFace[] {
  const faces: ParsedFontFace[] = [];
  const blockRe = /@font-face\s*\{([^}]+)\}/g;
  for (const match of css.matchAll(blockRe)) {
    const body = match[1];
    const family = /font-family:\s*['"]?([^'";]+)['"]?/.exec(body)?.[1]?.trim();
    const urlPath = /src:\s*url\(\s*\/?([^)'"]+)\s*\)/.exec(body)?.[1]?.trim();
    if (!family || !urlPath) continue;
    const weight = /font-weight:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? '400';
    const style = /font-style:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? 'normal';
    const stretch = /font-stretch:\s*([^;]+)/.exec(body)?.[1]?.trim() ?? 'normal';
    faces.push({ family, path: urlPath, weight, style, stretch });
  }
  return faces;
}

describe('CARD_FONT_SPECS parity with fonts.css', () => {
  // @ts-expect-error Node-only test; tsconfig.app.json has no node types
  const root = process.cwd();
  const css = fs.readFileSync(path.join(root, 'src/styles/fonts.css'), 'utf8');
  const cssFaces = parseFontsCss(css);

  it('matches fonts.css (family, weight, style, stretch=normal, file path) and exists in public/', () => {
    for (const spec of CARD_FONT_SPECS) {
      const matched = cssFaces.find(
        (f) =>
          f.family === spec.family &&
          f.weight === spec.weight &&
          f.style === spec.style &&
          f.stretch === 'normal',
      );
      expect(matched, `No matching @font-face in fonts.css for ${spec.family} ${spec.weight} ${spec.style}`).toBeDefined();
      expect(matched!.path).toBe(spec.path);
      expect(fs.existsSync(path.join(root, 'public', spec.path))).toBe(true);
    }
  });
});
