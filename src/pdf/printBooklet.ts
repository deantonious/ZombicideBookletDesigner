import { waitForImages } from './waitForRender';
import { whenRecolorsSettled } from '../data/recolorSvg';

/**
 * Waits for recoloured ribbon/cover SVGs, web fonts, and all booklet images
 * before opening the browser's native print dialog. Without this wait, a
 * stored custom ribbon colour or a just-uploaded/still-decoding image can
 * print with stale default styling or blank even though it displays fine
 * on-screen a moment later.
 */
export async function printBooklet(): Promise<void> {
  await whenRecolorsSettled();
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  const bookletEl = document.querySelector('.booklet-pages');
  if (bookletEl) {
    await Promise.all([document.fonts.ready, waitForImages(bookletEl)]);
  }
  window.print();
}
