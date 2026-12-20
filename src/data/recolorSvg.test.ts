import { describe, expect, it } from 'vitest';
import { EDITION_THEMES } from './editionThemes';
import { recolorSvgText } from './recolorSvg';

const publicSvgs = import.meta.glob<string>('/public/images/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

describe('recolorSvgText', () => {
  it('replaces a single exact fill match', () => {
    const svg = '<svg><path style="fill:rgb(255,194,13);"/><path style="fill:rgb(35,31,32);"/></svg>';
    expect(recolorSvgText(svg, 'rgb(255,194,13)', '#ED287F')).toBe(
      '<svg><path style="fill:#ED287F;"/><path style="fill:rgb(35,31,32);"/></svg>',
    );
  });

  it('returns null when there are zero matches', () => {
    const svg = '<svg><path style="fill:rgb(35,31,32);"/></svg>';
    expect(recolorSvgText(svg, 'rgb(255,194,13)', '#ED287F')).toBeNull();
  });

  it('returns null when there are multiple matches', () => {
    const svg = '<svg><path style="fill:rgb(255,194,13);"/><path style="fill:rgb(255,194,13);"/></svg>';
    expect(recolorSvgText(svg, 'rgb(255,194,13)', '#ED287F')).toBeNull();
  });
});

describe('theme SVG ribbonSourceFills guard', () => {
  it('each declared ribbonSourceFills value appears exactly once in its SVG', () => {
    for (const theme of Object.values(EDITION_THEMES)) {
      const sideStripKey = `/public/${theme.images.sideStrip}`;
      const warningKey = `/public/${theme.images.coverWarningStripe}`;
      const sideStripSvg = publicSvgs[sideStripKey];
      const warningSvg = publicSvgs[warningKey];

      expect(sideStripSvg, sideStripKey).toBeDefined();
      expect(warningSvg, warningKey).toBeDefined();

      expect(recolorSvgText(sideStripSvg, theme.ribbonSourceFills.sideStrip, '#ED287F'), sideStripKey).not.toBeNull();
      expect(recolorSvgText(warningSvg, theme.ribbonSourceFills.coverWarningStripe, '#ED287F'), warningKey).not.toBeNull();
    }
  });
});
