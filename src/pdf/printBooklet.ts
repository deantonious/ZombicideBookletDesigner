import { waitForImages } from './waitForRender';

/**
 * Waits for web fonts and all booklet images before opening the browser's
 * native print dialog. Without this wait, a just-uploaded or still-decoding
 * image can print blank even though it displays fine on-screen a moment later.
 */
export async function printBooklet(): Promise<void> {
  const bookletEl = document.querySelector('.booklet-pages');
  if (bookletEl) {
    await Promise.all([document.fonts.ready, waitForImages(bookletEl)]);
  }
  window.print();
}
