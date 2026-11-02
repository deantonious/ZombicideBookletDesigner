import { describe, expect, it } from 'vitest';
import { fitLegendGrid } from './useLegendFit';

describe('fitLegendGrid', () => {
  it('uses one column for a tall narrow box', () => {
    const r = fitLegendGrid(4, 70, 63, 74, 400);
    expect(r.columns).toBe(1);
    expect(r.scale).toBeGreaterThan(1);
  });

  it('uses one row of columns for a wide short box', () => {
    const r = fitLegendGrid(4, 70, 63, 400, 70);
    expect(r.columns).toBe(4);
  });

  it('clamps scale to [0.4, 1.25]', () => {
    expect(fitLegendGrid(3, 70, 63, 5000, 5000).scale).toBe(1.25);
    expect(fitLegendGrid(3, 70, 63, 10, 10).scale).toBe(0.4);
  });

  it('breaks ties toward less wasted area', () => {
    // 3 items in a square-ish box: 2 cols leaves a hole, 3 cols/1 col do not.
    const r = fitLegendGrid(3, 70, 70, 3 * 70 + 6, 70);
    expect(r.columns).toBe(3);
  });

  it('handles a single item and n = 0', () => {
    expect(fitLegendGrid(1, 70, 63, 100, 100).columns).toBe(1);
    expect(fitLegendGrid(0, 70, 63, 100, 100).columns).toBe(1);
  });

  it('never exceeds the box when scale is not clamped', () => {
    const { columns, scale } = fitLegendGrid(7, 70, 63, 300, 200);
    const rows = Math.ceil(7 / columns);
    expect(columns * 70 * scale + (columns - 1) * 3).toBeLessThanOrEqual(300 + 1e-6);
    expect(rows * 63 * scale + (rows - 1) * 3).toBeLessThanOrEqual(200 + 1e-6);
  });
});
