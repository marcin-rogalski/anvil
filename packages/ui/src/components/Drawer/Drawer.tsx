import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { IconButton } from '../IconButton/IconButton';

export function Drawer({
  open,
  title,
  onClose,
  wide = false,
  onWideChange,
  tabs,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  wide?: boolean | undefined;
  onWideChange?: ((wide: boolean) => void) | undefined;
  tabs?: ReactNode | undefined;
  children: ReactNode;
}) {
  const drawerRef = useRef<HTMLElement>(null);

  // Focus moves in so Escape reaches the drawer, and returns to the opener on close.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    drawerRef.current?.focus();
    return () => opener?.focus();
  }, [open]);

  if (!open) return null;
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
      data-wide={wide ? true : undefined}
      onKeyDown={closeOnEscape}
    >
      <div className="anvil-drawer-header">
        <h2 className="anvil-drawer-title">{title}</h2>
        {onWideChange === undefined ? null : (
          <IconButton
            icon="expand"
            label={`Widen the ${title.toLowerCase()}`}
            pressed={wide}
            onClick={() => onWideChange(!wide)}
          />
        )}
        <IconButton
          icon="close"
          label={`Close the ${title.toLowerCase()}`}
          shortcut="Esc"
          onClick={onClose}
        />
      </div>
      {tabs}
      <div className="anvil-drawer-body">{children}</div>
    </aside>
  );
}
