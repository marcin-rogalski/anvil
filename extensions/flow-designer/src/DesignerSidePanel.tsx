import { useState } from 'react';
import type { ReactNode } from 'react';
import { FloatingPanel, Tabs } from '@anvil/ui';
import { PANEL_WIDTH } from './designerColumns';

const TABS = [
  { id: 'toolbox', label: 'Toolbox' },
  { id: 'inspector', label: 'Inspector' },
] as const;

type PanelTab = (typeof TABS)[number]['id'];

/** The panel on the canvas' end edge: the toolbox and the inspector, one tab each. Collapsed,
    it is one button in the same corner. */
export function DesignerSidePanel({
  isCollapsed,
  widthPx,
  onResize,
  onCollapsedChange,
  toolbox,
  inspector,
}: {
  isCollapsed: boolean;
  widthPx: number;
  onResize: (widthPx: number) => void;
  onCollapsedChange: (isCollapsed: boolean) => void;
  toolbox: ReactNode;
  inspector: ReactNode;
}) {
  const [tab, setTab] = useState<PanelTab>('toolbox');
  return (
    <FloatingPanel
      side="end"
      label="Designer panel"
      title={
        <Tabs
          tabs={TABS}
          value={tab}
          onChange={(id) => setTab(id as PanelTab)}
          ariaLabel="Designer panel sections"
        />
      }
      widthPx={widthPx}
      resize={{ label: 'Resize the designer panel', ...PANEL_WIDTH, onResize }}
      collapse={{
        isCollapsed,
        icon: 'inspector',
        collapseLabel: 'Collapse the designer panel',
        expandLabel: 'Open the designer panel',
        onCollapsedChange,
      }}
    >
      {tab === 'toolbox' ? toolbox : inspector}
    </FloatingPanel>
  );
}
