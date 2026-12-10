import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Button, type ButtonSize, type ButtonVariant } from '../Button/Button';
import { Icon } from '../Icon/Icon';

export interface MenuButtonItem {
  readonly label: string;
  readonly onSelect: () => void;
}

/**
 * A button and the menu beside it: the button runs its own action, the chevron opens
 * the wider choices. Escape, a click outside or a scroll closes the menu.
 */
export function MenuButton({
  label,
  onAction,
  items,
  menuLabel,
  variant = 'primary',
  size,
  loading = false,
  disabled = false,
}: {
  label: string;
  onAction: () => void;
  items: readonly MenuButtonItem[];
  menuLabel: string;
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ readonly top: number; readonly right: number }>();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const openMenu = (): void => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect === undefined) {
      return;
    }
    setAnchor({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
    setOpen(true);
  };

  const closeAndFocusTrigger = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) {
      return;
    }
    itemRefs.current[0]?.focus();
    const onPointerDown = (event: PointerEvent): void => {
      const wrapper = triggerRef.current?.parentElement;
      if (wrapper === undefined || wrapper === null) {
        return;
      }
      if (!wrapper.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onScroll = (): void => setOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const count = items.length;
    const current = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement | null);
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      itemRefs.current[(current + 1) % count]?.focus();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      itemRefs.current[(current - 1 + count) % count]?.focus();
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      itemRefs.current[0]?.focus();
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      itemRefs.current[count - 1]?.focus();
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <span className="anvil-menu-button">
      <Button
        variant={variant}
        size={size}
        loading={loading}
        disabled={disabled}
        onClick={() => {
          setOpen(false);
          onAction();
        }}
      >
        {label}
      </Button>
      <button
        ref={triggerRef}
        type="button"
        className="anvil-icon-button anvil-menu-button-trigger"
        aria-label={menuLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || loading}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <Icon name="chevron" />
      </button>
      {open && anchor !== undefined ? (
        <div
          role="menu"
          aria-label={menuLabel}
          className="anvil-menu"
          style={{ top: anchor.top, right: anchor.right }}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, index) => (
            <div role="none" key={item.label}>
              <button
                ref={(node) => {
                  itemRefs.current[index] = node;
                }}
                type="button"
                role="menuitem"
                className="anvil-menu-item"
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </span>
  );
}
