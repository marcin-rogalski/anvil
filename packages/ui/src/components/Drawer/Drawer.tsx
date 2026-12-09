import {
  useEffect,
  useRef,
  useState,
  type AnimationEvent,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { IconButton } from '../IconButton/IconButton';
import { ScrollArea } from '../ScrollArea/ScrollArea';

// The sheet stops short of the whole frame: a drag never covers more than three
// quarters of the body. The floor matches the --anvil-drawer-width token, so the
// sheet never starts narrower than it can be dragged to.
const MAX_WIDTH_RATIO = 0.75;
const MIN_WIDTH_PX = 440;
const KEYBOARD_STEP_PX = 32;

const clampWidth = (width: number, min: number, max: number): number =>
  Math.min(Math.max(width, min), max);

export function Drawer({
  open,
  title,
  onClose,
  tabs,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  tabs?: ReactNode | undefined;
  children: ReactNode;
}) {
  const drawerRef = useRef<HTMLElement>(null);
  const [widthPx, setWidthPx] = useState<number | undefined>(undefined);
  const [maxWidthPx, setMaxWidthPx] = useState(Number.POSITIVE_INFINITY);
  const [prevOpen, setPrevOpen] = useState(open);
  const [isClosing, setIsClosing] = useState(false);

  // Closing plays the exit swipe before the sheet leaves, so the flag is adjusted while
  // rendering: the close commit already carries it and the sheet never blinks out. With
  // no animation to play — reduced motion, or a DOM without matchMedia — it leaves at once.
  if (prevOpen !== open) {
    setPrevOpen(open);
    const reduced =
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setIsClosing(!open && !reduced);
  }
  const isRendered = open || isClosing;

  // The exit animation ends the life; the timer is the net for a missed animationend.
  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(() => setIsClosing(false), 400);
    return () => clearTimeout(timer);
  }, [isClosing]);

  const leave = (event: AnimationEvent<HTMLElement>): void => {
    if (!isClosing || event.animationName !== 'anvil-drawer-slide-out') return;
    setIsClosing(false);
  };

  // Focus moves in so Escape reaches the drawer, and returns to the opener on close.
  // preventScroll: the sheet waits off-screen to the right, and a plain focus would pan
  // the whole frame sideways to reveal it.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    drawerRef.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const bodyWidth = drawerRef.current?.parentElement?.clientWidth ?? 0;
      const max =
        bodyWidth > 0
          ? Math.max(Math.floor(bodyWidth * MAX_WIDTH_RATIO), MIN_WIDTH_PX)
          : Number.POSITIVE_INFINITY;
      setMaxWidthPx(max);
      // Every measurement re-clamps: shrinking the window must pull the sheet back in.
      setWidthPx((width) =>
        clampWidth(
          width ?? Math.round(drawerRef.current?.getBoundingClientRect().width ?? 0),
          MIN_WIDTH_PX,
          max,
        ),
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);

  // The approval notice sits clear of the sheet, so the sheet publishes its width.
  useEffect(() => {
    if (widthPx === undefined) return;
    drawerRef.current?.parentElement?.style.setProperty('--anvil-drawer-width', `${widthPx}px`);
  }, [widthPx]);

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const startX = event.clientX;
    const startWidth = drawerRef.current?.getBoundingClientRect().width ?? 0;
    event.preventDefault();
    const move = (pointer: globalThis.PointerEvent) => {
      setWidthPx(clampWidth(startWidth + (startX - pointer.clientX), MIN_WIDTH_PX, maxWidthPx));
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  };

  const stepWidth = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowLeft'
        ? KEYBOARD_STEP_PX
        : event.key === 'ArrowRight'
          ? -KEYBOARD_STEP_PX
          : 0;
    if (step === 0) return;
    event.preventDefault();
    setWidthPx(clampWidth((widthPx ?? MIN_WIDTH_PX) + step, MIN_WIDTH_PX, maxWidthPx));
  };

  if (!isRendered) return null;
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
    // Dialogs portal their keys through here, and Escape in a field must not discard its view.
    const keptBy = '[role="dialog"], input, textarea, select, [contenteditable="true"]';
    if (event.target instanceof Element && event.target.closest(keptBy) !== null) return;
    onClose();
  };
  return (
    <aside
      ref={drawerRef}
      tabIndex={-1}
      className="anvil-drawer"
      aria-label={title}
      data-closing={isClosing ? '' : undefined}
      style={widthPx === undefined ? undefined : { width: widthPx }}
      onKeyDown={closeOnEscape}
      onAnimationEnd={leave}
    >
      <hr
        aria-orientation="vertical"
        aria-label={`Resize the ${title.toLowerCase()}`}
        aria-valuemin={MIN_WIDTH_PX}
        aria-valuemax={Number.isFinite(maxWidthPx) ? maxWidthPx : undefined}
        aria-valuenow={widthPx}
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={stepWidth}
      />
      <div className="anvil-drawer-header">
        <h2 className="anvil-drawer-title">{title}</h2>
        <IconButton
          icon="close"
          label={`Close the ${title.toLowerCase()}`}
          shortcut="Esc"
          onClick={onClose}
        />
      </div>
      {tabs}
      <ScrollArea className="anvil-drawer-body">{children}</ScrollArea>
    </aside>
  );
}
