import { useEffect, useState, type CSSProperties } from 'react';
import type { EditionTheme } from '../../data/editionThemes';
import { getRecoloredSvgUrl } from '../../data/recolorSvg';
import { ribbonStainColor } from '../../data/ribbonColor';

interface RecoloredUrls {
  forKey: string;
  sideStrip: string;
  coverWarningStripe: string;
}

/**
 * Computes CSS custom-property overrides for a custom `Campaign.ribbonColor`.
 * Returns `{}` when `ribbonHex` is undefined so default/legacy campaigns stay
 * completely untouched and trigger no extra network requests.
 */
export function useRibbonColorVars(theme: EditionTheme, ribbonHex: string | undefined): CSSProperties {
  const [urls, setUrls] = useState<RecoloredUrls | null>(null);
  const forKey = ribbonHex ? `${theme.id}|${ribbonHex}` : null;

  useEffect(() => {
    if (!ribbonHex || !forKey) return;
    let cancelled = false;
    Promise.all([
      getRecoloredSvgUrl(theme.images.sideStrip, theme.ribbonSourceFills.sideStrip, ribbonHex),
      getRecoloredSvgUrl(theme.images.coverWarningStripe, theme.ribbonSourceFills.coverWarningStripe, ribbonHex),
    ]).then(([sideStrip, coverWarningStripe]) => {
      if (cancelled) return;
      setUrls({ forKey, sideStrip, coverWarningStripe });
    });
    return () => {
      cancelled = true;
    };
  }, [theme.id, theme.images.sideStrip, theme.images.coverWarningStripe, theme.ribbonSourceFills.sideStrip, theme.ribbonSourceFills.coverWarningStripe, ribbonHex, forKey]);

  if (!ribbonHex) return {};

  const vars: Record<string, string> = {
    '--theme-ribbon-stain-color': ribbonStainColor(ribbonHex, theme.colors.accent),
    '--theme-cover-accent': ribbonHex,
  };
  if (urls && urls.forKey === forKey) {
    vars['--theme-side-strip-image'] = `url("${urls.sideStrip}")`;
    vars['--theme-cover-warning-image'] = `url("${urls.coverWarningStripe}")`;
  }
  return vars as CSSProperties;
}
