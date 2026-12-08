import { describe, expect, it } from 'vitest';
import { calculateColumnWidth } from './ColumnResizeHandle';

const limits = { minPx: 200, maxPx: 400 };

describe('calculateColumnWidth', () => {
  it('widens a column whose right edge is dragged right', () => {
    expect(calculateColumnWidth({ startPx: 240, pointerDeltaPx: 60, edge: 'end', ...limits })).toBe(
      300,
    );
  });

  it('widens a column whose left edge is dragged left', () => {
    expect(
      calculateColumnWidth({ startPx: 280, pointerDeltaPx: -60, edge: 'start', ...limits }),
    ).toBe(340);
  });

  it('stops at the narrowest and the widest the column may be', () => {
    expect(
      calculateColumnWidth({ startPx: 240, pointerDeltaPx: -500, edge: 'end', ...limits }),
    ).toBe(200);
    expect(
      calculateColumnWidth({ startPx: 240, pointerDeltaPx: 500, edge: 'end', ...limits }),
    ).toBe(400);
  });

  it('keeps the narrowest width when the canvas leaves no room to grow', () => {
    expect(
      calculateColumnWidth({
        startPx: 240,
        pointerDeltaPx: 100,
        edge: 'end',
        minPx: 200,
        maxPx: 150,
      }),
    ).toBe(200);
  });
});
