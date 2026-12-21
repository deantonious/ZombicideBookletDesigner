import { useEffect, useState } from 'react';

// Phones / small tablets (touch + <=1024px) or any extremely narrow window
// (<=600px). A merely resized desktop window (fine pointer) stays usable.
// `screen` guards keep print media from ever matching.
export const PHONE_QUERY = 'screen and ((pointer: coarse) and (max-width: 1024px)), screen and (max-width: 600px)';

export function isPhoneViewport(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(PHONE_QUERY).matches;
}

export function useIsPhone(): boolean {
  const [match, setMatch] = useState(isPhoneViewport);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return match;
}

const FLAG = 'zcb-allow-small-screen';
export function readOverride(): boolean {
  try { return sessionStorage.getItem(FLAG) === '1'; } catch { return false; }
}
export function writeOverride(): void {
  try { sessionStorage.setItem(FLAG, '1'); } catch { /* ignore */ }
}
