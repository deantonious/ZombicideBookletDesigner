import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { PageSize } from '../data/types';

const PAGE_DIMENSIONS_CM: Record<PageSize, [number, number]> = {
  A4: [21, 29.7],
  Zombicide: [23.09, 27.94],
};

/**
 * Waits for every <img> inside the container to finish loading (or fail)
 * before resolving. html2canvas captures whatever is currently painted, so
 * a tile/token image that hasn't finished loading yet would render blank.
 */
async function waitForImages(container: ParentNode): Promise<void> {
  const images = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
    }),
  );
}

/**
 * Rasterizes each `.page` element currently mounted under `.booklet-pages`
 * into a PDF page, at a fixed physical size matching the campaign's chosen
 * page size. Requires the booklet preview to actually be visible/laid out
 * (not display:none) when called - html2canvas can't capture an element
 * with no layout box.
 */
export async function exportBookletPdf(pageSize: PageSize, filename: string): Promise<void> {
  const bookletEl = document.querySelector('.booklet-pages');
  if (!bookletEl) {
    throw new Error('There is nothing to export yet - add a mission first.');
  }

  await Promise.all([document.fonts.ready, waitForImages(bookletEl)]);

  const pageEls = Array.from(document.querySelectorAll<HTMLElement>('.booklet-pages .page'));
  if (pageEls.length === 0) {
    throw new Error('There is nothing to export yet - add a mission first.');
  }

  const [widthCm, heightCm] = PAGE_DIMENSIONS_CM[pageSize];
  const pdf = new jsPDF({ unit: 'cm', format: [widthCm, heightCm], orientation: 'portrait' });

  for (let i = 0; i < pageEls.length; i++) {
    const canvas = await html2canvas(pageEls[i], {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
    });
    // JPEG, not PNG: the page backgrounds are photographic/noisy dust
    // textures that barely compress under PNG's lossless DEFLATE (a single
    // page came out ~48MB as PNG vs. under 1MB as JPEG at this scale).
    const imageData = canvas.toDataURL('image/jpeg', 0.85);

    if (i > 0) pdf.addPage([widthCm, heightCm], 'portrait');
    pdf.addImage(imageData, 'JPEG', 0, 0, widthCm, heightCm);
  }

  pdf.save(filename);
}
