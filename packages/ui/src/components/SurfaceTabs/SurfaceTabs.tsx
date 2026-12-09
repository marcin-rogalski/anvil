import { type DragEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export type SurfaceTab = { id: string; label: string; icon?: IconName | undefined };

/** The id the settings segment reports; surface ids are namespaced, so it never collides. */
export const SETTINGS_TAB_ID = 'settings';

/** How many leading surface tabs a ⌘ digit reaches: ⌘1 to ⌘9. */
export const SURFACE_SHORTCUT_LIMIT = 9;

type DropMark = { id: string; side: 'before' | 'after' };

function calculateMovedOrder(
  ids: readonly string[],
  movedId: string,
  toIndex: number,
): readonly string[] {
  const rest = ids.filter((id) => id !== movedId);
  return [...rest.slice(0, toIndex), movedId, ...rest.slice(toIndex)];
}

function calculateDroppedOrder(
  ids: readonly string[],
  movedId: string,
  mark: DropMark,
): readonly string[] {
  const rest = ids.filter((id) => id !== movedId);
  const targetIndex = rest.indexOf(mark.id);
  return calculateMovedOrder(ids, movedId, targetIndex + (mark.side === 'after' ? 1 : 0));
}

function isSameOrder(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

/** The surface tabs and the settings gear. With `onReorder`, surfaces drag to a new place and
 * ⌥⇧← / ⌥⇧→ move the selected one; the gear always stays last. */
export function SurfaceTabs({
  tabs,
  value,
  onChange,
  onReorder,
  ariaLabel = 'Surfaces',
  settingsLabel = 'Settings',
}: {
  tabs: readonly SurfaceTab[];
  value: string;
  onChange: (id: string) => void;
  onReorder?: ((ids: readonly string[]) => void) | undefined;
  ariaLabel?: string | undefined;
  settingsLabel?: string | undefined;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setOverflowing] = useState(false);
  const [draggedId, setDraggedId] = useState<string | undefined>(undefined);
  const [dropMark, setDropMark] = useState<DropMark | undefined>(undefined);
  const surfaceIds = tabs.map((tab) => tab.id);
  const ids = [...surfaceIds, SETTINGS_TAB_ID];

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() =>
      setOverflowing(scroller.scrollWidth > scroller.clientWidth),
    );
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const select = (id: string) => {
    onChange(id);
    rootRef.current?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`)?.focus();
  };

  const moveSelectedBy = (offset: number) => {
    const index = surfaceIds.indexOf(value);
    const toIndex = index + offset;
    if (onReorder === undefined || index === -1 || toIndex < 0 || toIndex >= surfaceIds.length) {
      return;
    }
    onReorder(calculateMovedOrder(surfaceIds, value, toIndex));
  };

  const endDrag = () => {
    setDraggedId(undefined);
    setDropMark(undefined);
  };

  const dragHandlersFor = (id: string) =>
    onReorder === undefined
      ? {}
      : {
          draggable: true,
          onDragStart: (event: DragEvent<HTMLButtonElement>) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', id);
            setDraggedId(id);
          },
          onDragOver: (event: DragEvent<HTMLButtonElement>) => {
            if (draggedId === undefined) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            const box = event.currentTarget.getBoundingClientRect();
            const side = event.clientX < box.left + box.width / 2 ? 'before' : 'after';
            if (dropMark?.id !== id || dropMark.side !== side) setDropMark({ id, side });
          },
          onDrop: (event: DragEvent<HTMLButtonElement>) => {
            event.preventDefault();
            if (draggedId !== undefined && dropMark !== undefined && dropMark.id !== draggedId) {
              const order = calculateDroppedOrder(surfaceIds, draggedId, dropMark);
              if (!isSameOrder(order, surfaceIds)) onReorder(order);
            }
            endDrag();
          },
          onDragEnd: endDrag,
        };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.altKey &&
      event.shiftKey &&
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
    ) {
      event.preventDefault();
      moveSelectedBy(event.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    const index = ids.indexOf(value);
    const target =
      event.key === 'ArrowRight'
        ? ids[(index + 1) % ids.length]
        : event.key === 'ArrowLeft'
          ? ids[(index - 1 + ids.length) % ids.length]
          : event.key === 'Home'
            ? ids[0]
            : event.key === 'End'
              ? ids[ids.length - 1]
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    select(target);
  };

  return (
    <div
      ref={rootRef}
      role="tablist"
      aria-label={ariaLabel}
      className="anvil-surface-tabs"
      data-overflowing={isOverflowing ? true : undefined}
      onKeyDown={onKeyDown}
    >
      <div ref={scrollRef} className="anvil-surface-tabs-scroll">
        {tabs.map((tab, index) => {
          const isSelected = tab.id === value;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`surface-tab-${tab.id}`}
              data-tab-id={tab.id}
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              title={index < SURFACE_SHORTCUT_LIMIT ? `${tab.label} (⌘${index + 1})` : tab.label}
              className="anvil-surface-tab"
              data-dragging={draggedId === tab.id ? true : undefined}
              data-drop={dropMark?.id === tab.id ? dropMark.side : undefined}
              onClick={() => onChange(tab.id)}
              {...dragHandlersFor(tab.id)}
            >
              {tab.icon === undefined ? null : <Icon name={tab.icon} />}
              <span className="anvil-surface-tab-label">
                <span className="anvil-surface-tab-text">{tab.label}</span>
                <span className="anvil-surface-tab-reserve" aria-hidden="true">
                  {tab.label}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <span className="anvil-surface-tabs-divider" aria-hidden="true" />
      <button
        type="button"
        role="tab"
        id={`surface-tab-${SETTINGS_TAB_ID}`}
        data-tab-id={SETTINGS_TAB_ID}
        data-kind="settings"
        aria-selected={value === SETTINGS_TAB_ID}
        aria-label={settingsLabel}
        tabIndex={value === SETTINGS_TAB_ID ? 0 : -1}
        title={`${settingsLabel} (⌘,)`}
        className="anvil-surface-tab"
        onClick={() => onChange(SETTINGS_TAB_ID)}
      >
        <Icon name="gear" />
      </button>
    </div>
  );
}
