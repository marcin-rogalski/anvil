import { type KeyboardEvent, useRef } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export type Tab = { id: string; label: string; icon?: IconName | undefined };

/** The id a tab carries when `Tabs` is given `panelId`; the panel names it in `aria-labelledby`. */
export function getTabIdForPanel(panelId: string, tabId: string): string {
  return `${panelId}-tab-${tabId}`;
}

export function Tabs({
  tabs,
  value,
  onChange,
  ariaLabel,
  panelId,
}: {
  tabs: readonly Tab[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string | undefined;
  panelId?: string | undefined;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const ids = tabs.map((tab) => tab.id);
  const focusableId = ids.includes(value) ? value : ids[0];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // A chord such as ⌥⌘← belongs to the app, not to the tab list.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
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
    onChange(target);
    listRef.current?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(target)}"]`)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className="anvil-tabs"
      onKeyDown={onKeyDown}
    >
      {tabs.map((tab) => {
        const isSelected = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={panelId === undefined ? undefined : getTabIdForPanel(panelId, tab.id)}
            data-tab-id={tab.id}
            aria-selected={isSelected}
            aria-controls={isSelected ? panelId : undefined}
            tabIndex={tab.id === focusableId ? 0 : -1}
            className="anvil-tab"
            data-selected={isSelected ? true : undefined}
            onClick={() => onChange(tab.id)}
          >
            {tab.icon === undefined ? null : <Icon name={tab.icon} />}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
