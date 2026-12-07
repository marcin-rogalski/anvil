import type { KeyboardEvent, ReactNode } from 'react';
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
  if (!open) return null;
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    // A dialog opened from inside the drawer is portalled, yet its keys still bubble here.
    if (event.target instanceof Element && event.target.closest('[role="dialog"]') !== null) {
      return;
    }
    onClose();
  };
  return (
    <aside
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
