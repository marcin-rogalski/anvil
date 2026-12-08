import { useEffect, useState } from 'react';
import type { AnimationEvent, KeyboardEvent, ReactNode } from 'react';
import { IconButton } from '@anvil/ui';
import { ColumnResizeHandle } from './ColumnResizeHandle';

const INSPECTOR_WIDTH = { minPx: 240, maxPx: 480 };
// The net for a missed animationend, longer than the exit animation in designerLayout.css.
const CLOSE_FALLBACK_MS = 400;

export function InspectorToggle({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
}) {
  return (
    <IconButton
      icon="inspector"
      label="Flow inspector"
      pressed={isOpen}
      onClick={() => onToggle(!isOpen)}
    />
  );
}

export function InspectorColumn({
  isOpen,
  widthPx,
  onResize,
  onClose,
  children,
}: {
  isOpen: boolean;
  widthPx: number;
  onResize: (widthPx: number) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [wasOpen, setWasOpen] = useState(isOpen);
  const [isClosing, setIsClosing] = useState(false);
  // Set while rendering, so the commit that closes the column already plays its exit.
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    setIsClosing(!isOpen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(() => setIsClosing(false), CLOSE_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [isClosing]);
  if (!isOpen && !isClosing) return null;

  const leave = (event: AnimationEvent<HTMLElement>) => {
    if (event.animationName === 'dl-inspector-out') setIsClosing(false);
  };
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // Escape in a field belongs to the field.
    const keptBy = '[role="dialog"], input, textarea, select, [contenteditable="true"]';
    if (event.target instanceof Element && event.target.closest(keptBy) !== null) return;
    // The designer sits in the shell's own sheet, which skips a handled Escape.
    event.preventDefault();
    onClose();
  };
  return (
    <aside
      tabIndex={-1}
      className="dl-inspector-column"
      aria-label="Flow inspector"
      data-closing={isClosing ? '' : undefined}
      style={{ width: widthPx }}
      onKeyDown={closeOnEscape}
      onAnimationEnd={leave}
    >
      <ColumnResizeHandle
        label="Resize the flow inspector"
        edge="start"
        widthPx={widthPx}
        {...INSPECTOR_WIDTH}
        onResize={onResize}
      />
      <div className="dl-inspector-bar">
        <h2 className="dl-inspector-bar-title">Inspector</h2>
        <IconButton
          icon="close"
          label="Close the flow inspector"
          shortcut="Esc"
          onClick={onClose}
        />
      </div>
      <div className="dl-inspector-body">{children}</div>
    </aside>
  );
}
