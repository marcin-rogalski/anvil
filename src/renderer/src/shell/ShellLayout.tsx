import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, Spinner } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { ExtensionsView } from './ExtensionsView';
import { menuEntriesFrom } from './menuEntries';
import type { MenuEntry } from './menuEntries';
import { viewDefinitionFor } from './viewRegistry';
import { ViewErrorBoundary } from './ViewErrorBoundary';
import './shell.css';

type Listing = IpcResponse<'extensions.list'>['extensions'];

export interface ShellLayoutProps {
  readonly settings: boolean;
  readonly onNavigate: (route: string) => void;
}

export function ShellLayout({ settings, onNavigate }: ShellLayoutProps) {
  const [listing, setListing] = useState<Listing | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('extensions.list', {})
      .then((response) => {
        if (live) setListing(response.extensions);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      live = false;
    };
  }, []);

  const entries: MenuEntry[] = listing === undefined ? [] : menuEntriesFrom(listing);
  const selected = entries.find((entry) => entry.id === selectedId) ?? entries[0];
  const definition = settings
    ? undefined
    : selected === undefined
      ? undefined
      : viewDefinitionFor(selected.id);
  const ViewComponent = definition?.component;
  const isSelected = (entry: MenuEntry): boolean => !settings && entry.id === selected?.id;

  return (
    <div className="shell">
      <nav className="shell-menu" aria-label="Views">
        <ul className="shell-menu-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={isSelected(entry) ? 'shell-menu-item is-selected' : 'shell-menu-item'}
                aria-current={isSelected(entry) ? 'page' : undefined}
                onClick={() => {
                  setSelectedId(entry.id);
                  onNavigate('');
                }}
              >
                {entry.menuIcon === undefined ? null : (
                  <span className="shell-menu-icon" aria-hidden="true">
                    {entry.menuIcon}
                  </span>
                )}
                <span>{entry.title}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="shell-menu-bottom">
          <button
            type="button"
            className={settings ? 'shell-menu-item is-selected' : 'shell-menu-item'}
            aria-current={settings ? 'page' : undefined}
            onClick={() => onNavigate(settings ? '' : 'settings')}
          >
            <span>Settings</span>
          </button>
        </div>
      </nav>
      <main className="shell-content">
        <div className="shell-view">
          {settings ? (
            <ExtensionsView />
          ) : loadError !== undefined ? (
            <ErrorState title="The shell could not load the view list" message={loadError} />
          ) : listing === undefined ? (
            <Spinner label="Loading views" />
          ) : selected === undefined || ViewComponent === undefined ? (
            selected === undefined ? (
              <EmptyState
                title="No views registered"
                hint="Approved extensions contribute their views to this menu."
              />
            ) : (
              <ErrorState
                title="This view is not available"
                message="Only bundled first-party views can render; an external extension's view needs the runtime loader."
              />
            )
          ) : (
            <ViewErrorBoundary viewId={selected.id}>
              <ViewComponent />
            </ViewErrorBoundary>
          )}
        </div>
        {definition?.footer === undefined ? null : (
          <footer className="shell-footer">{definition.footer}</footer>
        )}
      </main>
    </div>
  );
}
