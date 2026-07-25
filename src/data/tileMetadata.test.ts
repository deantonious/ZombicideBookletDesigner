import { describe, expect, it } from 'vitest';
import { rotatedRoadEdges } from './tileMetadata';

describe('rotatedRoadEdges', () => {
  it('returns the base edges unchanged at rotation 0', () => {
    expect(rotatedRoadEdges('1R', 0)).toEqual(['top', 'right']);
  });

  it('rotates edges clockwise as the tile rotates', () => {
    // 1R base is top+right; rotating 90deg clockwise moves top->right, right->bottom.
    expect(rotatedRoadEdges('1R', 90)).toEqual(['right', 'bottom']);
    expect(rotatedRoadEdges('1R', 180)).toEqual(['bottom', 'left']);
    expect(rotatedRoadEdges('1R', 270)).toEqual(['left', 'top']);
  });

  it('returns an empty array for tiles with no road edges, at any rotation', () => {
    expect(rotatedRoadEdges('14R', 0)).toEqual([]);
    expect(rotatedRoadEdges('14R', 90)).toEqual([]);
  });

  it('returns an empty array for an unknown tile name', () => {
    expect(rotatedRoadEdges('does-not-exist', 0)).toEqual([]);
  });
});
