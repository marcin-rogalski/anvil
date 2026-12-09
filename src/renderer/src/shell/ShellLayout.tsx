import { useEffect, useState } from 'react';
import {
  EmptyState,
  ErrorState,
  IconButton,
  SETTINGS_TAB_ID,
  Spinner,
  StatusChip,
  SurfaceTabs,
  useViewLayout,
} from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import { ApprovalPrompt } from './ApprovalPrompt';
import { InspectorDrawer } from './InspectorDrawer';
import { ListenerStatusChip } from './ListenerStatusChip';
import { menuEntriesFrom } from './menuEntries';
import type { MenuEntry } from './menuEntries';
import { SettingsSidebar } from './SettingsSidebar';
import { SettingsView } from './SettingsView';
import { settingsEntriesFrom } from './settingsEntries';
import {
  FIRST_SETTINGS_SECTION,
  SETTINGS_SECTIONS,
  type ResolvedSettingsSection,
} from './settingsSections';
import { mergeSurfaceOrder, sortSurfacesBySavedOrder } from './surfaceOrder';
import { findSurfaceIdFromShortcut, isInspectorShortcut } from './surfaceShortcut';
import { useAppPreferences } from './appPreferences';
import { findLastSurfaceId, saveLastSurfaceId } from './lastSurface';
import { usePendingApprovals } from './usePendingApprovals';
import { settingsComponentFor, viewDefinitionFor } from './viewRegistry';
import { ViewErrorBoundary } from './ViewErrorBoundary';
import './shell.css';

type Listing = IpcResponse<'extensions.list'>['extensions'];

// Main opens the window with the hiddenInset title bar on macOS only.
const titleBar = globalThis.navigator?.userAgent.includes('Macintosh') ? 'inset' : undefined;

export interface ShellLayoutProps {
  readonly settingsSectionId?: string | undefined;
  readonly onNavigate: (route: string) => void;
}

export function ShellLayout({ settingsSectionId, onNavigate }: ShellLayoutProps) {
  const settings = settingsSectionId !== undefined;
  const [listing, setListing] = useState<Listing | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [reviewedApprovalId, setReviewedApprovalId] = useState<string | undefined>(undefined);
  const [shellLayout, changeShellLayout] = useViewLayout('shell', {
    surfaceOrder: [] as readonly string[],
  });
  const preferences = useAppPreferences();
  const isApprovalNoticeShown = preferences?.showApprovalPrompt ?? true;
  // Fixed at the first render: a later change in Settings must not move the surface.
  const [openingIds] = useState<readonly (string | undefined)[]>(() => [
    preferences?.openOnSurfaceId ?? undefined,
    findLastSurfaceId(),
  ]);
  const pendingApprovals = usePendingApprovals();
  const pendingCount = pendingApprovals.length;
  const waitingLabel =
    pendingCount === 1 ? '1 approval is waiting' : `${pendingCount} approvals are waiting`;

  // The menu follows the gate: an extension fact (approval, revocation, switch) reloads
  // the listing, so a surface leaves the strip the moment its extension does.
  useEffect(() => {
    let live = true;
    const reload = (): void => {
      getIpcClient()
        .invoke('extensions.list', {})
        .then((response) => {
          if (live) setListing(response.extensions);
        })
        .catch((error: unknown) => {
          if (live) setLoadError(error instanceof Error ? error.message : String(error));
        });
    };
    reload();
    const unsubscribe = getIpcClient().on('facts.appended', ({ fact }) => {
      if (fact.type.startsWith('extension.')) reload();
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  const entries: MenuEntry[] = listing === undefined ? [] : menuEntriesFrom(listing);
  const settingsEntries = settingsEntriesFrom(listing ?? []);
  const appSection =
    settingsSectionId === undefined
      ? undefined
      : SETTINGS_SECTIONS.find((one) => one.id === settingsSectionId);
  const settingsEntry =
    settingsSectionId === undefined || appSection !== undefined
      ? undefined
      : settingsEntries.find((one) => one.id === settingsSectionId);
  // A contributed id whose listing has not arrived yet renders a spinner; an id nothing
  // holds falls back to the first app section, as a stale route always did.
  const resolvedSettings: ResolvedSettingsSection | undefined =
    appSection !== undefined
      ? { kind: 'app', section: appSection }
      : settingsEntry !== undefined
        ? {
            kind: 'contributed',
            entry: settingsEntry,
            component: settingsComponentFor(settingsEntry.id),
          }
        : settingsSectionId === undefined || listing !== undefined
          ? { kind: 'app', section: FIRST_SETTINGS_SECTION }
          : undefined;
  const surfaces = sortSurfacesBySavedOrder(
    entries.filter((entry) => entry.region === 'workspace'),
    shellLayout.surfaceOrder,
  );
  const inspectorViews = entries.filter((entry) => entry.region === 'inspector');
  const selected =
    surfaces.find((entry) => entry.id === selectedId) ??
    openingIds
      .map((id) => surfaces.find((entry) => entry.id === id))
      .find((entry) => entry !== undefined) ??
    surfaces[0];
  const shownSurfaceId = settings ? undefined : selected?.id;
  const definition =
    settings || selected === undefined ? undefined : viewDefinitionFor(selected.id);
  const activeTabId = settings ? SETTINGS_TAB_ID : (selected?.id ?? '');
  const ViewSidebar = definition?.sidebar;
  const sidebarTitle = settings ? 'Settings' : selected?.title;
  const sidebar =
    settingsSectionId !== undefined ? (
      <SettingsSidebar
        sectionId={settingsSectionId}
        entries={settingsEntries}
        onNavigate={onNavigate}
      />
    ) : ViewSidebar === undefined || selected === undefined ? undefined : (
      <ViewErrorBoundary viewId={`${selected.id}.sidebar`}>
        <ViewSidebar />
      </ViewErrorBoundary>
    );
  const ViewComponent = definition?.component;

  useEffect(() => {
    if (shownSurfaceId !== undefined) saveLastSurfaceId(shownSurfaceId);
  }, [shownSurfaceId]);

  const selectSurface = (id: string): void => {
    if (id === SETTINGS_TAB_ID) {
      // Clicking Settings again leaves it: with no workspace surface the strip holds no
      // other tab, and settings would otherwise be a one-way door.
      onNavigate(settings ? '' : 'settings');
      return;
    }
    setSelectedId(id);
    onNavigate('');
  };

  // A press outside the sheet folds it. The title bar is left alone, so its own toggle
  // decides there, and a dialog opened over the frame does not count as outside.
  useEffect(() => {
    if (!isInspectorOpen) return;
    const foldOnOutsidePress = (event: PointerEvent): void => {
      if (!(event.target instanceof Element)) return;
      // A dialog's backdrop closes the dialog; the sheet under it stays.
      const kept = '.anvil-drawer, .shell-header, [role="dialog"], .anvil-dialog-backdrop';
      if (event.target.closest(kept) !== null) return;
      setIsInspectorOpen(false);
    };
    document.addEventListener('pointerdown', foldOnOutsidePress);
    return () => document.removeEventListener('pointerdown', foldOnOutsidePress);
  }, [isInspectorOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // A modal dialog owns the keyboard: the frame must not change underneath it.
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      if (isInspectorShortcut(event)) {
        event.preventDefault();
        setIsInspectorOpen((isOpen) => !isOpen);
        return;
      }
      const id = findSurfaceIdFromShortcut(event, surfaces);
      if (id === undefined) return;
      event.preventDefault();
      selectSurface(id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="shell" data-title-bar={titleBar}>
      <header className="shell-header">
        <p className="shell-title">
          <strong>Anvil</strong>
          <span>{settings ? 'Settings' : selected?.title}</span>
        </p>
        <div className="shell-actions">
          {pendingCount === 0 ? null : (
            <IconButton
              icon="shield"
              label={waitingLabel}
              badge={pendingCount}
              onClick={() => setReviewedApprovalId(pendingApprovals[0]?.id)}
            />
          )}
          <IconButton
            icon="inspector"
            label="Inspector"
            shortcut="⌥⌘I"
            pressed={isInspectorOpen}
            onClick={() => setIsInspectorOpen((isOpen) => !isOpen)}
          />
        </div>
      </header>
      <div className="shell-body" data-sidebar={sidebar === undefined ? 'none' : undefined}>
        {sidebar === undefined ? null : (
          <aside className="shell-sidebar anvil-scroll" aria-label={`${sidebarTitle} sidebar`}>
            {sidebar}
          </aside>
        )}
        <main className="shell-content">
          <div className="shell-strip">
            <SurfaceTabs
              tabs={surfaces.map((entry) => ({
                id: entry.id,
                label: entry.title,
                icon: entry.icon,
              }))}
              value={activeTabId}
              onChange={selectSurface}
              onReorder={(ids) =>
                changeShellLayout({
                  surfaceOrder: mergeSurfaceOrder(shellLayout.surfaceOrder, ids),
                })
              }
            />
          </div>
          <div
            className="shell-view anvil-scroll"
            role="tabpanel"
            aria-labelledby={activeTabId === '' ? undefined : `surface-tab-${activeTabId}`}
          >
            {settingsSectionId !== undefined ? (
              resolvedSettings === undefined ? (
                <Spinner label="Loading settings sections" />
              ) : (
                <SettingsView section={resolvedSettings} surfaces={surfaces} />
              )
            ) : loadError !== undefined ? (
              <ErrorState title="The shell could not load the view list" message={loadError} />
            ) : listing === undefined ? (
              <Spinner label="Loading views" />
            ) : selected === undefined ? (
              <EmptyState
                title="No views registered"
                hint="Approved extensions contribute their views as tabs."
              />
            ) : ViewComponent === undefined ? (
              <ErrorState
                title="This view is not available"
                message="Only bundled first-party views can render; an external extension's view needs the runtime loader."
              />
            ) : (
              <ViewErrorBoundary viewId={selected.id}>
                <ViewComponent />
              </ViewErrorBoundary>
            )}
          </div>
        </main>
        <InspectorDrawer
          open={isInspectorOpen}
          views={inspectorViews}
          onClose={() => setIsInspectorOpen(false)}
        />
        <ApprovalPrompt
          approvals={pendingApprovals}
          isNoticeShown={isApprovalNoticeShown}
          reviewedId={reviewedApprovalId}
          onReview={setReviewedApprovalId}
        />
      </div>
      <footer className="shell-footer">
        <div className="shell-footer-surface">{definition?.footer}</div>
        <div className="shell-footer-system">
          {pendingCount === 0 ? null : (
            <StatusChip tone="attention">{pendingCount} waiting for approval</StatusChip>
          )}
          <ListenerStatusChip />
        </div>
      </footer>
    </div>
  );
}
