import type { KeyboardEvent, PointerEvent } from 'react';

// The column edge a handle sits on: start is its left edge, end its right.
type ColumnEdge = 'start' | 'end';

const KEYBOARD_STEP_PX = 16;
// However wide a column is dragged, the canvas between the columns keeps this much room.
const CANVAS_MIN_PX = 320;

export function calculateColumnWidth({
  startPx,
  pointerDeltaPx,
  edge,
  minPx,
  maxPx,
}: {
  startPx: number;
  pointerDeltaPx: number;
  edge: ColumnEdge;
  minPx: number;
  maxPx: number;
}): number {
  const grownPx = edge === 'end' ? pointerDeltaPx : -pointerDeltaPx;
  return Math.round(Math.min(Math.max(startPx + grownPx, minPx), Math.max(minPx, maxPx)));
}

export function ColumnResizeHandle({
  label,
  edge,
  widthPx,
  minPx,
  maxPx,
  onResize,
}: {
  label: string;
  edge: ColumnEdge;
  widthPx: number;
  minPx: number;
  maxPx: number;
  onResize: (widthPx: number) => void;
}) {
  const findMaxPxFrom = (handle: HTMLElement): number => {
    const canvas = handle
      .closest('.dl-editor-body')
      ?.querySelector<HTMLElement>('.designer-canvas');
    if (canvas === null || canvas === undefined) return maxPx;
    return Math.min(maxPx, widthPx + canvas.clientWidth - CANVAS_MIN_PX);
  };

  const startDrag = (event: PointerEvent<HTMLHRElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const limitPx = findMaxPxFrom(event.currentTarget);
    const editor = event.currentTarget.closest<HTMLElement>('.dl-editor');
    if (editor !== null) editor.dataset.resizing = '';
    const move = (pointer: globalThis.PointerEvent) =>
      onResize(
        calculateColumnWidth({
          startPx: widthPx,
          pointerDeltaPx: pointer.clientX - startX,
          edge,
          minPx,
          maxPx: limitPx,
        }),
      );
    const stop = () => {
      if (editor !== null) delete editor.dataset.resizing;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  };

  const stepWidth = (event: KeyboardEvent<HTMLHRElement>) => {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    onResize(
      calculateColumnWidth({
        startPx: widthPx,
        pointerDeltaPx: direction * KEYBOARD_STEP_PX,
        edge,
        minPx,
        maxPx: findMaxPxFrom(event.currentTarget),
      }),
    );
  };

  return (
    <hr
      className={`dl-resize-handle is-${edge}`}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={minPx}
      aria-valuemax={maxPx}
      aria-valuenow={widthPx}
      tabIndex={0}
      onPointerDown={startDrag}
      onKeyDown={stepWidth}
    />
  );
}
