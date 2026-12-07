import { useEffect, useState } from 'react';
import { Drawer, ErrorState, getTabIdForPanel, Tabs } from '@anvil/ui';
import { ExtensionRegistryPanel } from './ExtensionRegistryPanel';
import type { MenuEntry } from './menuEntries';
import { viewDefinitionFor } from './viewRegistry';
import { ViewErrorBoundary } from './ViewErrorBoundary';

const REGISTRY_PANEL_ID = 'shell.extension-registry';
const INSPECTOR_PANEL_ID = 'inspector-panel';

export function InspectorDrawer({
  open,
  views,
  onClose,
}: {
  open: boolean;
  views: readonly MenuEntry[];
  onClose: () => void;
}) {
  const [isWide, setIsWide] = useState(false);
  const [panelId, setPanelId] = useState<string | undefined>(undefined);
  const panels = [
    ...views.map((view) => ({ id: view.id, label: view.title })),
    { id: REGISTRY_PANEL_ID, label: 'Extensions' },
  ];
  const activeId = panels.find((panel) => panel.id === panelId)?.id ?? panels[0]?.id ?? '';
  const opensWide = views.find((view) => view.id === activeId)?.opensWide === true;

  useEffect(() => {
    if (open) setIsWide(opensWide);
  }, [open, opensWide]);
  const ViewComponent =
    activeId === REGISTRY_PANEL_ID ? undefined : viewDefinitionFor(activeId)?.component;

  return (
    <Drawer
      open={open}
      title="Inspector"
      onClose={onClose}
      wide={isWide}
      onWideChange={setIsWide}
      tabs={
        <Tabs
          ariaLabel="Inspector views"
          tabs={panels}
          value={activeId}
          onChange={setPanelId}
          panelId={INSPECTOR_PANEL_ID}
        />
      }
    >
      <div
        className="shell-inspector-view"
        role="tabpanel"
        id={INSPECTOR_PANEL_ID}
        aria-labelledby={getTabIdForPanel(INSPECTOR_PANEL_ID, activeId)}
      >
        {activeId === REGISTRY_PANEL_ID ? (
          <ExtensionRegistryPanel />
        ) : ViewComponent === undefined ? (
          <ErrorState
            title="This view is not available"
            message="Only bundled first-party views can render; an external extension's view needs the runtime loader."
          />
        ) : (
          <ViewErrorBoundary viewId={activeId}>
            <ViewComponent />
          </ViewErrorBoundary>
        )}
      </div>
    </Drawer>
  );
}
