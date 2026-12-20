import { downloadBlob } from '../../data/cards/downloadBlob';
import { CARD_DIMENSIONS, type StudioCard } from '../../data/cards/types';
import { rasterizeCardFaceOffscreen } from '../render/rasterize';
import {
  computeSheetLayout,
  cutRectForSlot,
  groupCardsBySize,
  mirrorDuplexSlot,
  PAPER_PRESETS,
  resolveDuplexOrientation,
  type BackLayoutMode,
  type CutMarkMode,
  type PaperPresetId,
  type PaperSizeMm,
  type SheetLayout,
  type SheetOrientation,
} from './sheetLayout';

const PT_PER_MM = 72 / 25.4;

function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}

export interface CardPrintSettings {
  paperPreset: PaperPresetId;
  customWidthMm: number;
  customHeightMm: number;
  orientation: SheetOrientation;
  marginMm: number;
  bleedMm: number;
  gapMm: number;
  cutMarks: CutMarkMode;
  markLengthMm: number;
  dpi: 300 | 600;
  backLayout: BackLayoutMode;
  backOffsetXMm: number;
  backOffsetYMm: number;
  includeCalibrationPage: boolean;
}

export const DEFAULT_PRINT_SETTINGS: CardPrintSettings = {
  paperPreset: 'a4',
  customWidthMm: 210,
  customHeightMm: 297,
  orientation: 'auto',
  marginMm: 5,
  bleedMm: 3,
  gapMm: 2,
  cutMarks: 'corners',
  markLengthMm: 4,
  dpi: 300,
  backLayout: 'duplex-long',
  backOffsetXMm: 0,
  backOffsetYMm: 0,
  includeCalibrationPage: false,
};

export function resolvePaperSize(settings: CardPrintSettings): PaperSizeMm {
  if (settings.paperPreset === 'custom') {
    return {
      widthMm: Math.max(50, settings.customWidthMm || 210),
      heightMm: Math.max(50, settings.customHeightMm || 297),
    };
  }
  return PAPER_PRESETS[settings.paperPreset];
}

export interface PrintSummary {
  totalCards: number;
  totalSheets: number;
  groups: Array<{
    key: string;
    cardCount: number;
    perPage: number;
    pagesPerSide: number;
    orientationUsed: 'portrait' | 'landscape';
    layout: SheetLayout;
  }>;
}

export function estimatePrintSummary(cards: StudioCard[], settings: CardPrintSettings): PrintSummary {
  const paper = resolvePaperSize(settings);
  const foldPair = settings.backLayout === 'fold';
  const isDuplex = settings.backLayout === 'duplex-long' || settings.backLayout === 'duplex-short';
  const groupsRaw = groupCardsBySize(cards);
  const effectiveOrientation = isDuplex
    ? resolveDuplexOrientation(groupsRaw, {
        paper,
        orientation: settings.orientation,
        marginMm: settings.marginMm,
        bleedMm: settings.bleedMm,
        gapMm: settings.gapMm,
        foldPair,
      })
    : settings.orientation;

  let totalCards = 0;
  let totalSheets = settings.includeCalibrationPage ? 1 : 0;
  const groups = groupsRaw.map((g) => {
    const layout = computeSheetLayout({
      paper,
      orientation: effectiveOrientation,
      marginMm: settings.marginMm,
      cardTrim: { widthMm: g.trimWidthMm, heightMm: g.trimHeightMm },
      bleedMm: settings.bleedMm,
      gapMm: settings.gapMm,
      foldPair,
    });
    const perPage = Math.max(0, layout.perPage);
    const pagesPerSide = perPage > 0 ? Math.ceil(g.cards.length / perPage) : 0;
    totalCards += g.cards.length;
    totalSheets += pagesPerSide * (isDuplex ? 2 : 1);
    return {
      key: g.key,
      cardCount: g.cards.length,
      perPage,
      pagesPerSide,
      orientationUsed: layout.orientationUsed,
      layout,
    };
  });

  return { totalCards, totalSheets, groups };
}

function formatDateStamp(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export async function buildAndDownloadCardPdf(
  cards: StudioCard[],
  settings: CardPrintSettings,
  onProgress?: (done: number, total: number, label: string) => void,
): Promise<Uint8Array> {
  // Lazy-load pdf-lib so the main bundle stays untouched
  const { PDFDocument, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } =
    await import('pdf-lib');

  const pdfDoc = await PDFDocument.create();
  const paper = resolvePaperSize(settings);
  const foldPair = settings.backLayout === 'fold';
  const isDuplex = settings.backLayout === 'duplex-long' || settings.backLayout === 'duplex-short';
  const groups = groupCardsBySize(cards);
  const effectiveOrientation = isDuplex
    ? resolveDuplexOrientation(groups, {
        paper,
        orientation: settings.orientation,
        marginMm: settings.marginMm,
        bleedMm: settings.bleedMm,
        gapMm: settings.gapMm,
        foldPair,
      })
    : settings.orientation;

  // Deduplicate rasterization work by (card.id, side)
  const uniqueFaces: Array<{ card: StudioCard; side: 'front' | 'back' }> = [];
  const seenFace = new Set<string>();
  for (const card of cards) {
    const fKey = `${card.id}:front`;
    if (!seenFace.has(fKey)) {
      seenFace.add(fKey);
      uniqueFaces.push({ card, side: 'front' });
    }
    if (settings.backLayout !== 'none') {
      const bKey = `${card.id}:back`;
      if (!seenFace.has(bKey)) {
        seenFace.add(bKey);
        uniqueFaces.push({ card, side: 'back' });
      }
    }
  }

  const embeddedImages = new Map<string, Awaited<ReturnType<typeof pdfDoc.embedPng>>>();
  let done = 0;
  const total = uniqueFaces.length;
  for (const entry of uniqueFaces) {
    onProgress?.(done, total, `${entry.card.name} (${entry.side})`);
    const blob = await rasterizeCardFaceOffscreen(
      entry.card,
      entry.side,
      settings.dpi,
      settings.bleedMm,
    );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const img = await pdfDoc.embedPng(bytes);
    embeddedImages.set(`${entry.card.id}:${entry.side}`, img);
    done += 1;
    onProgress?.(done, total, `${entry.card.name} (${entry.side})`);
  }

  // Helper converting top-left mm Y coordinate to PDF bottom-left pt Y coordinate
  function pdfY(pageHeightMm: number, topYmm: number, heightMm = 0): number {
    return mmToPt(pageHeightMm - topYmm - heightMm);
  }

  function drawCutMarks(
    page: ReturnType<typeof pdfDoc.addPage>,
    layout: SheetLayout,
    trimRects: Array<{ xMm: number; yMm: number; widthMm: number; heightMm: number }>,
    offsetXMm = 0,
    offsetYMm = 0,
  ) {
    if (settings.cutMarks === 'none' || trimRects.length === 0) return;
    const black = rgb(0, 0, 0);
    const strokeW = 0.25; // hairline 0.25 pt
    const markLen = Math.max(1, settings.markLengthMm);
    const gapOffset = settings.bleedMm > 0 ? Math.min(1.5, settings.bleedMm) : 0.8;

    if (settings.cutMarks === 'full') {
      for (const r of trimRects) {
        const x = r.xMm + offsetXMm;
        const y = r.yMm + offsetYMm;
        page.drawRectangle({
          x: mmToPt(x),
          y: pdfY(layout.pageHeightMm, y, r.heightMm),
          width: mmToPt(r.widthMm),
          height: mmToPt(r.heightMm),
          borderColor: black,
          borderWidth: strokeW,
        });
      }
      return;
    }

    // Corner crop marks placed outside the grid bounding box
    const xs = new Set<number>();
    const ys = new Set<number>();
    for (const r of trimRects) {
      const x = r.xMm + offsetXMm;
      const y = r.yMm + offsetYMm;
      xs.add(Number(x.toFixed(3)));
      xs.add(Number((x + r.widthMm).toFixed(3)));
      ys.add(Number(y.toFixed(3)));
      ys.add(Number((y + r.heightMm).toFixed(3)));
    }
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);

    for (const x of xs) {
      // Top mark
      page.drawLine({
        start: { x: mmToPt(x), y: pdfY(layout.pageHeightMm, Math.max(0.5, minY - gapOffset - markLen)) },
        end: { x: mmToPt(x), y: pdfY(layout.pageHeightMm, Math.max(0.5, minY - gapOffset)) },
        thickness: strokeW,
        color: black,
      });
      // Bottom mark
      page.drawLine({
        start: { x: mmToPt(x), y: pdfY(layout.pageHeightMm, Math.min(layout.pageHeightMm - 0.5, maxY + gapOffset)) },
        end: { x: mmToPt(x), y: pdfY(layout.pageHeightMm, Math.min(layout.pageHeightMm - 0.5, maxY + gapOffset + markLen)) },
        thickness: strokeW,
        color: black,
      });
    }
    for (const y of ys) {
      // Left mark
      page.drawLine({
        start: { x: mmToPt(Math.max(0.5, minX - gapOffset - markLen)), y: pdfY(layout.pageHeightMm, y) },
        end: { x: mmToPt(Math.max(0.5, minX - gapOffset)), y: pdfY(layout.pageHeightMm, y) },
        thickness: strokeW,
        color: black,
      });
      // Right mark
      page.drawLine({
        start: { x: mmToPt(Math.min(layout.pageWidthMm - 0.5, maxX + gapOffset)), y: pdfY(layout.pageHeightMm, y) },
        end: { x: mmToPt(Math.min(layout.pageWidthMm - 0.5, maxX + gapOffset + markLen)), y: pdfY(layout.pageHeightMm, y) },
        thickness: strokeW,
        color: black,
      });
    }
  }

  // Emit pages per card size group
  for (const group of groups) {
    const layout = computeSheetLayout({
      paper,
      orientation: effectiveOrientation,
      marginMm: settings.marginMm,
      cardTrim: { widthMm: group.trimWidthMm, heightMm: group.trimHeightMm },
      bleedMm: settings.bleedMm,
      gapMm: settings.gapMm,
      foldPair,
    });
    if (layout.perPage <= 0) continue;

    for (let offset = 0; offset < group.cards.length; offset += layout.perPage) {
      const slice = group.cards.slice(offset, offset + layout.perPage);
      const frontPage = pdfDoc.addPage([mmToPt(layout.pageWidthMm), mmToPt(layout.pageHeightMm)]);
      const frontTrimRects: Array<{ xMm: number; yMm: number; widthMm: number; heightMm: number }> = [];

      slice.forEach((card, i) => {
        const slot = layout.slots[i];
        const fImg = embeddedImages.get(`${card.id}:front`);
        const dim = CARD_DIMENSIONS[card.type];
        const bleed = settings.bleedMm;

        if (foldPair && slot.backTrimRect) {
          // Side-by-side fold: clip each full-bleed face to its own half so the center fold
          // seam has zero inner-bleed overlap and both outer edges keep symmetrical bleed.
          const bImg = embeddedImages.get(`${card.id}:back`);
          const fullW = dim.trimWidthMm + 2 * bleed;
          const fullH = dim.trimHeightMm + 2 * bleed;
          const seamX = slot.backTrimRect.xMm;

          if (fImg) {
            frontPage.pushOperators(
              pushGraphicsState(),
              rectangle(
                mmToPt(slot.bleedRect.xMm),
                pdfY(layout.pageHeightMm, slot.bleedRect.yMm, fullH),
                mmToPt(seamX - slot.bleedRect.xMm),
                mmToPt(fullH),
              ),
              clip(),
              endPath(),
            );
            frontPage.drawImage(fImg, {
              x: mmToPt(slot.bleedRect.xMm),
              y: pdfY(layout.pageHeightMm, slot.bleedRect.yMm, fullH),
              width: mmToPt(fullW),
              height: mmToPt(fullH),
            });
            frontPage.pushOperators(popGraphicsState());
          }
          if (bImg) {
            const rightEdge = slot.bleedRect.xMm + slot.bleedRect.widthMm;
            frontPage.pushOperators(
              pushGraphicsState(),
              rectangle(
                mmToPt(seamX),
                pdfY(layout.pageHeightMm, slot.bleedRect.yMm, fullH),
                mmToPt(rightEdge - seamX),
                mmToPt(fullH),
              ),
              clip(),
              endPath(),
            );
            frontPage.drawImage(bImg, {
              x: mmToPt(seamX - bleed),
              y: pdfY(layout.pageHeightMm, slot.bleedRect.yMm, fullH),
              width: mmToPt(fullW),
              height: mmToPt(fullH),
            });
            frontPage.pushOperators(popGraphicsState());
          }
          // Dashed fold seam line
          frontPage.drawLine({
            start: { x: mmToPt(seamX), y: pdfY(layout.pageHeightMm, slot.trimRect.yMm) },
            end: { x: mmToPt(seamX), y: pdfY(layout.pageHeightMm, slot.trimRect.yMm + slot.trimRect.heightMm) },
            thickness: 0.35,
            color: rgb(0.35, 0.35, 0.35),
            dashArray: [3, 2],
          });
          frontTrimRects.push(cutRectForSlot(slot, true));
        } else {
          if (fImg) {
            frontPage.drawImage(fImg, {
              x: mmToPt(slot.bleedRect.xMm),
              y: pdfY(layout.pageHeightMm, slot.bleedRect.yMm, slot.bleedRect.heightMm),
              width: mmToPt(slot.bleedRect.widthMm),
              height: mmToPt(slot.bleedRect.heightMm),
            });
          }
          frontTrimRects.push(cutRectForSlot(slot, false));
        }
      });

      drawCutMarks(frontPage, layout, frontTrimRects);

      // Duplex back page
      if (isDuplex && (settings.backLayout === 'duplex-long' || settings.backLayout === 'duplex-short')) {
        const backPage = pdfDoc.addPage([mmToPt(layout.pageWidthMm), mmToPt(layout.pageHeightMm)]);
        const backTrimRects: Array<{ xMm: number; yMm: number; widthMm: number; heightMm: number }> = [];
        const ox = settings.backOffsetXMm || 0;
        const oy = settings.backOffsetYMm || 0;

        slice.forEach((card, i) => {
          const frontSlot = layout.slots[i];
          const mirrored = mirrorDuplexSlot(
            frontSlot.col,
            frontSlot.row,
            layout.cols,
            layout.rows,
            settings.backLayout as 'duplex-long' | 'duplex-short',
            layout.orientationUsed,
          );
          const backSlot = layout.slots[mirrored.row * layout.cols + mirrored.col];
          const bImg = embeddedImages.get(`${card.id}:back`);
          if (bImg && backSlot) {
            backPage.drawImage(bImg, {
              x: mmToPt(backSlot.bleedRect.xMm + ox),
              y: pdfY(layout.pageHeightMm, backSlot.bleedRect.yMm + oy, backSlot.bleedRect.heightMm),
              width: mmToPt(backSlot.bleedRect.widthMm),
              height: mmToPt(backSlot.bleedRect.heightMm),
            });
            backTrimRects.push(backSlot.trimRect);
          }
        });

        drawCutMarks(backPage, layout, backTrimRects, ox, oy);
      }
    }
  }

  // Optional calibration sheet (50 mm ruler + alignment crosshairs)
  if (settings.includeCalibrationPage) {
    const calW = paper.widthMm;
    const calH = paper.heightMm;
    const calPage = pdfDoc.addPage([mmToPt(calW), mmToPt(calH)]);
    const black = rgb(0, 0, 0);

    calPage.drawText('CARD STUDIO - 100% PRINT CALIBRATION SHEET', {
      x: mmToPt(15),
      y: pdfY(calH, 18),
      size: 13,
      color: black,
    });
    calPage.drawText('Print at 100% / Actual Size (no scaling). Verify rulers measure exactly 50 mm.', {
      x: mmToPt(15),
      y: pdfY(calH, 26),
      size: 9,
      color: rgb(0.25, 0.25, 0.25),
    });

    // Horizontal 50 mm ruler
    const rx = 20;
    const ry = 42;
    calPage.drawLine({
      start: { x: mmToPt(rx), y: pdfY(calH, ry) },
      end: { x: mmToPt(rx + 50), y: pdfY(calH, ry) },
      thickness: 0.75,
      color: black,
    });
    for (let i = 0; i <= 50; i++) {
      const h = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.5 : 2;
      calPage.drawLine({
        start: { x: mmToPt(rx + i), y: pdfY(calH, ry) },
        end: { x: mmToPt(rx + i), y: pdfY(calH, ry - h) },
        thickness: i % 10 === 0 ? 0.6 : 0.35,
        color: black,
      });
    }
    calPage.drawText('0 mm', { x: mmToPt(rx - 2), y: pdfY(calH, ry + 5), size: 7, color: black });
    calPage.drawText('50 mm', { x: mmToPt(rx + 46), y: pdfY(calH, ry + 5), size: 7, color: black });

    // Vertical 50 mm ruler
    const vx = 95;
    const vy = 42;
    calPage.drawLine({
      start: { x: mmToPt(vx), y: pdfY(calH, vy) },
      end: { x: mmToPt(vx), y: pdfY(calH, vy + 50) },
      thickness: 0.75,
      color: black,
    });
    for (let i = 0; i <= 50; i++) {
      const wl = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.5 : 2;
      calPage.drawLine({
        start: { x: mmToPt(vx), y: pdfY(calH, vy + i) },
        end: { x: mmToPt(vx + wl), y: pdfY(calH, vy + i) },
        thickness: i % 10 === 0 ? 0.6 : 0.35,
        color: black,
      });
    }

    // Center & corner alignment crosshairs
    const targets: Array<[number, number]> = [
      [15, 15],
      [calW - 15, 15],
      [15, calH - 15],
      [calW - 15, calH - 15],
      [calW / 2, calH / 2],
    ];
    for (const [cx, cy] of targets) {
      calPage.drawCircle({
        x: mmToPt(cx),
        y: pdfY(calH, cy),
        size: mmToPt(4),
        borderColor: black,
        borderWidth: 0.4,
      });
      calPage.drawLine({
        start: { x: mmToPt(cx - 6), y: pdfY(calH, cy) },
        end: { x: mmToPt(cx + 6), y: pdfY(calH, cy) },
        thickness: 0.35,
        color: black,
      });
      calPage.drawLine({
        start: { x: mmToPt(cx), y: pdfY(calH, cy - 6) },
        end: { x: mmToPt(cx), y: pdfY(calH, cy + 6) },
        thickness: 0.35,
        color: black,
      });
    }
  }

  const pdfBytes = await pdfDoc.save();
  const ab = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength,
  ) as ArrayBuffer;
  const blob = new Blob([ab], { type: 'application/pdf' });
  downloadBlob(blob, `cards-${formatDateStamp()}.pdf`);
  return pdfBytes;
}
