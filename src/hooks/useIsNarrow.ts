import { useEffect, useState } from 'react';

// Phone layout breakpoint: <=768px switches the sidebar into a slide-in drawer
// and expands modals full-screen. Tablets in landscape and narrow desktop
// windows keep the desktop layout (their booklet pages still scale down to fit).
// `screen` guard keeps print media from ever matching.
export const NARROW_QUERY = 'screen and (max-width: 768px)';

export function useIsNarrow(): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return match;
}
