import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../Icon/Icon';

export type SurfaceTab = { id: string; label: string; icon?: IconName | undefined };

/** The id the settings segment reports; surface ids are namespaced, so it never collides. */
export const SETTINGS_TAB_ID = 'settings';

/** How many leading surface tabs a ⌘ digit reaches: ⌘1 to ⌘9. */
export const SURFACE_SHORTCUT_LIMIT = 9;

export function SurfaceTabs({
  tabs,
  value,
  onChange,
  ariaLabel = 'Surfaces',
  settingsLabel = 'Settings',
}: {
  tabs: readonly SurfaceTab[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string | undefined;
  settingsLabel?: string | undefined;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setOverflowing] = useState(false);
  const ids = [...tabs.map((tab) => tab.id), SETTINGS_TAB_ID];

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

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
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
              onClick={() => onChange(tab.id)}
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
