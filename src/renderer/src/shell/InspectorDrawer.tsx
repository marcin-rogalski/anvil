import { useEffect, useState } from 'react';
import { Drawer, ErrorState, Tabs } from '@anvil/ui';
import { ExtensionRegistryPanel } from './ExtensionRegistryPanel';
import type { MenuEntry } from './menuEntries';
import { viewDefinitionFor } from './viewRegistry';
import { ViewErrorBoundary } from './ViewErrorBoundary';

const REGISTRY_PANEL_ID = 'shell.extension-registry';

export function InspectorDrawer({
  open,
  views,
  onClose,
}: {
  open: boolean;
  views: readonly MenuEntry[];
  onClose: () => void;
}) {
  const [wide, setWide] = useState(false);
  const [panelId, setPanelId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!open) setWide(false);
  }, [open]);
  const panels = [
    ...views.map((view) => ({ id: view.id, label: view.title })),
    { id: REGISTRY_PANEL_ID, label: 'Extensions' },
  ];
  const activeId = panels.find((panel) => panel.id === panelId)?.id ?? panels[0]?.id ?? '';
  const ViewComponent =
    activeId === REGISTRY_PANEL_ID ? undefined : viewDefinitionFor(activeId)?.component;

  return (
    <Drawer
      open={open}
      title="Inspector"
      onClose={onClose}
      wide={wide}
      onWideChange={setWide}
      tabs={
        <Tabs ariaLabel="Inspector views" tabs={panels} value={activeId} onChange={setPanelId} />
      }
    >
      <div className="shell-inspector-view">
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
