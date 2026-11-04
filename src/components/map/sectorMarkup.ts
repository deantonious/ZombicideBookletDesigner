import type { MapSector } from '../../data/types';
import { GRID_SIZE } from '../../data/mapGeometry';
import { extendDash, sectorDashes, traceSectorLoops, type Point } from './sectorGeometry';

// Sector SHAPES (fill + dashed border) as plain SVG markup strings with
// every style inlined as presentation attributes - no CSS classes. One
// builder, two consumers that both need to slot the shapes BETWEEN tiles and
// tokens (tokens draw over the dashes, sector names draw over tokens):
// - the booklet/print map (SectorOverlay layer="shapes", injected into an
//   inline <svg> that MapDiagramView renders before its tokens);
// - the map editor, where tiles and tokens live in ONE Fabric canvas, so
//   the shapes can't be an HTML layer in between - they're rasterized from
//   sectorShapesSvgDocument into a Fabric image stacked above the tiles and
//   below the tokens (useFabricCanvas). An SVG loaded as an image can't see
//   the page's stylesheets, which is why nothing here may rely on CSS.

// Outline width in world px. Drawn at double this width and clipped to the
// sector's own rects, so only the inner half shows: the line sits INSET in
// its sector and two adjacent sectors show two parallel lines (as on the
// printed boards) rather than one shared line.
const OUTLINE_PX = 3.5;
// Visible yellow band: from OUTLINE_EDGE_PX to OUTLINE_DASH_PX inward from
// the path edge, black frame on both sides of it (see dashesMarkup).
const OUTLINE_DASH_PX = 2.75;
const OUTLINE_EDGE_PX = 0.75;
// Target dash period in world px, tied to the tile grid: a tenth of a tile,
// i.e. exactly 2 periods per brush cell at the default 5x5 grid, so default-
// grid edges fit with no stretching at all. sectorDashes still fits a whole
// number of periods per edge for any other grid, so corners stay L-shaped.
const DASH_PERIOD = GRID_SIZE / 10;

const SECTOR_FILL = 'rgba(0,0,0,0.5)';
const DASH_YELLOW = '#f5c400';

const r2 = (v: number) => Math.round(v * 100) / 100;
const pathD = (lines: Point[][], close: boolean) =>
  lines.map((ps) => `M${ps.map((p) => `${r2(p.x)} ${r2(p.y)}`).join('L')}${close ? 'Z' : ''}`).join('');

/** Drop shadow under the dashed band, like the printed boards. Referenced
 * from a wrapper <g> AROUND the clipped dashes, never the clipped group
 * itself: on one element SVG applies filter before clip-path, which would
 * cut the shadow off at the sector edge. */
export const shadowFilterMarkup = (id: string) =>
  `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%">` +
  `<feDropShadow dx="1.5" dy="1.5" stdDeviation="0.75" flood-color="#000" flood-opacity="0.7"/></filter>`;

/**
 * The yellow-dashes-framed-in-black border, as individual dash polylines
 * (see sectorDashes) so the gaps between dashes are fully transparent - a
 * continuous black band under a dasharray would fill them. Each layer is
 * stroked at DOUBLE its visible width and expected inside a clip of the
 * shape, so only the inner half shows: black frame (dashes extended at
 * both ends -> black end caps), yellow dash, then a thin black outer edge
 * line drawn on top using the extended dashes too.
 */
export function dashesMarkup(loops: Point[][], period = DASH_PERIOD, scale = 1): string {
  const dashes = sectorDashes(loops, period);
  const frame = pathD(dashes.map((ds) => extendDash(ds, OUTLINE_EDGE_PX * scale)), false);
  const stroke = (d: string, color: string, w: number) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${r2(w * 2 * scale)}" stroke-linejoin="miter" stroke-linecap="butt"/>`;
  return (
    stroke(frame, '#000', OUTLINE_PX) +
    stroke(pathD(dashes, false), DASH_YELLOW, OUTLINE_DASH_PX) +
    stroke(frame, '#000', OUTLINE_EDGE_PX)
  );
}

/** Fill + clipped, shadowed dashed border for every non-empty sector. `idPrefix`
 * namespaces the clipPath/filter ids (document-global once inlined in the
 * page). Ids are index-based, never sector ids, so imported data can't
 * inject markup through them. */
export function sectorShapesMarkup(sectors: MapSector[], idPrefix: string): string {
  const visible = sectors.filter((s) => s.rects.length > 0);
  if (visible.length === 0) return '';
  const shadowId = `${idPrefix}-shadow`;
  let out = shadowFilterMarkup(shadowId);
  visible.forEach((sector, i) => {
    const clipId = `${idPrefix}-clip${i}`;
    const loops = traceSectorLoops(sector.rects);
    const rects = sector.rects.map((r) => `<rect x="${r2(r.x)}" y="${r2(r.y)}" width="${r2(r.w)}" height="${r2(r.h)}"/>`).join('');
    out +=
      `<clipPath id="${clipId}">${rects}</clipPath>` +
      // Filled from the traced outline (evenodd keeps holes open), not
      // per-rect: abutting translucent rects would leave darker anti-aliased
      // seams along every internal rect edge.
      `<path d="${pathD(loops, true)}" fill="${SECTOR_FILL}" fill-rule="evenodd"/>` +
      `<g filter="url(#${shadowId})"><g clip-path="url(#${clipId})">${dashesMarkup(loops)}</g></g>`;
  });
  return out;
}

/** World-px area an editor-side layer should cover. */
export interface WorldExtent {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/** Bounding box of the sectors' rects (plus optional extra bounds), padded by
 * one cell and snapped out to whole cells so it stays stable while painting.
 * Null when there is nothing to cover. */
export function worldExtent(
  sectors: MapSector[],
  extra?: { minX: number; minY: number; maxX: number; maxY: number } | null,
): WorldExtent | null {
  let minX = extra?.minX ?? Infinity;
  let minY = extra?.minY ?? Infinity;
  let maxX = extra?.maxX ?? -Infinity;
  let maxY = extra?.maxY ?? -Infinity;
  for (const sec of sectors) {
    for (const r of sec.rects) {
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.w);
      maxY = Math.max(maxY, r.y + r.h);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const originX = (Math.floor(minX / GRID_SIZE) - 1) * GRID_SIZE;
  const originY = (Math.floor(minY / GRID_SIZE) - 1) * GRID_SIZE;
  return {
    originX,
    originY,
    width: (Math.ceil(maxX / GRID_SIZE) + 1) * GRID_SIZE - originX,
    height: (Math.ceil(maxY / GRID_SIZE) + 1) * GRID_SIZE - originY,
  };
}

/** Standalone SVG document of the sector shapes over the world area
 * [originX, originX+width] x [originY, originY+height], rasterized at
 * `pixelScale` px per world px - for loading as a Fabric image placed at
 * left/top = origin (see useFabricCanvas). Null when nothing to draw. */
export function sectorShapesSvgDocument(
  sectors: MapSector[],
  originX: number,
  originY: number,
  width: number,
  height: number,
  pixelScale: number,
): string | null {
  const inner = sectorShapesMarkup(sectors, 'zcb-sectors');
  if (!inner) return null;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * pixelScale}" height="${height * pixelScale}" ` +
    `viewBox="${originX} ${originY} ${width} ${height}">${inner}</svg>`
  );
}

export const SECTOR_FILL_COLOR = SECTOR_FILL;
