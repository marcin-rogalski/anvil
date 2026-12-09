import {
  type AnimationEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { IconName } from '../Icon/Icon';
import { IconButton } from '../IconButton/IconButton';
import { ScrollArea } from '../ScrollArea/ScrollArea';

export type PanelSide = 'start' | 'end';

export interface PanelResize {
  readonly label: string;
  readonly minPx: number;
  readonly maxPx: number;
  readonly onResize: (widthPx: number) => void;
}

export interface PanelCollapse {
  readonly isCollapsed: boolean;
  readonly icon: IconName;
  readonly collapseLabel: string;
  readonly expandLabel: string;
  readonly onCollapsedChange: (isCollapsed: boolean) => void;
}

type PanelMotion = 'folding' | 'unfolding';

const KEYBOARD_STEP_PX = 16;
// The net for a fold whose animationend never arrives; longer than the fold itself.
const FOLD_TIMEOUT_MS = 400;

const isMotionAllowed = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
// However wide a panel is dragged, it never covers more than half of the surface under it.
const MAX_SURFACE_SHARE = 0.5;

export function calculatePanelWidth({
  startPx,
  pointerDeltaPx,
  side,
  minPx,
  maxPx,
}: {
  startPx: number;
  pointerDeltaPx: number;
  side: PanelSide;
  minPx: number;
  maxPx: number;
}): number {
  const grownPx = side === 'start' ? pointerDeltaPx : -pointerDeltaPx;
  return Math.round(Math.min(Math.max(startPx + grownPx, minPx), Math.max(minPx, maxPx)));
}

/** A panel floating over a canvas surface, against its start or end edge. With `collapse`
    it shrinks to its icon button in the same corner; with `resize` its inner edge drags. */
export function FloatingPanel({
  side,
  label,
  title,
  actions,
  height = 'fill',
  widthPx,
  resize,
  collapse,
  children,
}: {
  side: PanelSide;
  label: string;
  title?: ReactNode | undefined;
  actions?: ReactNode | undefined;
  height?: 'fill' | 'content' | undefined;
  widthPx?: number | undefined;
  resize?: PanelResize | undefined;
  collapse?: PanelCollapse | undefined;
  children: ReactNode;
}) {
  const [motion, setMotion] = useState<PanelMotion | undefined>(undefined);
  const isCollapsed = collapse?.isCollapsed === true;
  const asideRef = useRef<HTMLElement>(null);
  const collapsedRef = useRef<HTMLDivElement>(null);
  const isFocusFollowingRef = useRef(false);
  // A caller's inline collapse changes every render; the fold's net must not restart with it.
  const reportCollapsedRef = useRef(collapse?.onCollapsedChange);
  useEffect(() => {
    reportCollapsedRef.current = collapse?.onCollapsedChange;
  });

  // The panel folds into its button's corner first, and only then reports the collapse.
  const fold = (): void => {
    isFocusFollowingRef.current = true;
    if (isMotionAllowed()) setMotion('folding');
    else reportCollapsedRef.current?.(true);
  };
  const unfold = (): void => {
    isFocusFollowingRef.current = true;
    reportCollapsedRef.current?.(false);
    if (isMotionAllowed()) setMotion('unfolding');
  };
  const finishMotion = (): void => {
    if (motion === 'folding') reportCollapsedRef.current?.(true);
    setMotion(undefined);
  };

  useEffect(() => {
    if (motion !== 'folding') return;
    const timer = setTimeout(() => {
      reportCollapsedRef.current?.(true);
      setMotion(undefined);
    }, FOLD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [motion]);

  // The button that was pressed unmounts with its side, so focus moves to its counterpart.
  useEffect(() => {
    if (!isFocusFollowingRef.current) return;
    isFocusFollowingRef.current = false;
    const counterpart = isCollapsed
      ? collapsedRef.current?.querySelector('button')
      : asideRef.current?.querySelector('.anvil-floating-panel-actions > button:last-child');
    if (counterpart instanceof HTMLElement) counterpart.focus();
  }, [isCollapsed]);

  if (collapse !== undefined && isCollapsed) {
    return (
      <div ref={collapsedRef} className="anvil-floating-panel-collapsed" data-side={side}>
        <IconButton
          icon={collapse.icon}
          label={collapse.expandLabel}
          expanded={false}
          onClick={unfold}
        />
      </div>
    );
  }
  return (
    <aside
      ref={asideRef}
      className="anvil-floating-panel"
      data-side={side}
      data-height={height}
      data-motion={motion}
      aria-label={label}
      style={widthPx === undefined ? undefined : { width: widthPx }}
      onAnimationEnd={(event: AnimationEvent<HTMLElement>) => {
        if (event.target === event.currentTarget) finishMotion();
      }}
    >
      {resize === undefined || widthPx === undefined ? null : (
        <PanelResizeHandle side={side} widthPx={widthPx} resize={resize} />
      )}
      <header className="anvil-floating-panel-head">
        {typeof title === 'string' ? (
          <h3 className="anvil-floating-panel-title">{title}</h3>
        ) : (
          title
        )}
        <span className="anvil-floating-panel-actions">
          {actions}
          {collapse === undefined ? null : (
            <IconButton
              icon={collapse.icon}
              label={collapse.collapseLabel}
              expanded
              onClick={fold}
            />
          )}
        </span>
      </header>
      <ScrollArea className="anvil-floating-panel-body">{children}</ScrollArea>
    </aside>
  );
}

function PanelResizeHandle({
  side,
  widthPx,
  resize,
}: {
  side: PanelSide;
  widthPx: number;
  resize: PanelResize;
}) {
  const findMaxPxFrom = (handle: HTMLElement): number => {
    const surfaceWidthPx = handle.closest('.anvil-floating-panel')?.parentElement?.clientWidth;
    if (surfaceWidthPx === undefined || surfaceWidthPx === 0) return resize.maxPx;
    return Math.min(resize.maxPx, Math.floor(surfaceWidthPx * MAX_SURFACE_SHARE));
  };

  const startDrag = (event: PointerEvent<HTMLHRElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const startX = event.clientX;
    const maxPx = findMaxPxFrom(event.currentTarget);
    const root = document.documentElement;
    root.dataset.anvilResizing = '';
    const move = (pointer: globalThis.PointerEvent) =>
      resize.onResize(
        calculatePanelWidth({
          startPx: widthPx,
          pointerDeltaPx: pointer.clientX - startX,
          side,
          minPx: resize.minPx,
          maxPx,
        }),
      );
    const stop = () => {
      delete root.dataset.anvilResizing;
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
    resize.onResize(
      calculatePanelWidth({
        startPx: widthPx,
        pointerDeltaPx: direction * KEYBOARD_STEP_PX,
        side,
        minPx: resize.minPx,
        maxPx: findMaxPxFrom(event.currentTarget),
      }),
    );
  };

  return (
    <hr
      className="anvil-floating-panel-resize"
      aria-orientation="vertical"
      aria-label={resize.label}
      aria-valuemin={resize.minPx}
      aria-valuemax={resize.maxPx}
      aria-valuenow={widthPx}
      tabIndex={0}
      onPointerDown={startDrag}
      onKeyDown={stepWidth}
    />
  );
}
