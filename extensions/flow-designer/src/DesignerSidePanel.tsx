import { useState } from 'react';
import type { ReactNode } from 'react';
import { IconButton, Tabs } from '@anvil/ui';
import { ColumnResizeHandle } from './ColumnResizeHandle';
import { PANEL_WIDTH } from './designerColumns';

const TABS = [
  { id: 'toolbox', label: 'Toolbox' },
  { id: 'inspector', label: 'Inspector' },
] as const;

type PanelTab = (typeof TABS)[number]['id'];

/** The floating panel on the canvas' right edge: the toolbox and the inspector, one tab each. */
export function DesignerSidePanel({
  isOpen,
  widthPx,
  onResize,
  onClose,
  toolbox,
  inspector,
}: {
  isOpen: boolean;
  widthPx: number;
  onResize: (widthPx: number) => void;
  onClose: () => void;
  toolbox: ReactNode;
  inspector: ReactNode;
}) {
  const [tab, setTab] = useState<PanelTab>('toolbox');
  if (!isOpen) return null;
  return (
    <aside className="dl-side-panel" aria-label="Designer panel" style={{ width: widthPx }}>
      <ColumnResizeHandle
        label="Resize the designer panel"
        edge="start"
        widthPx={widthPx}
        {...PANEL_WIDTH}
        onResize={onResize}
      />
      <header className="dl-side-panel-head">
        <Tabs
          tabs={TABS}
          value={tab}
          onChange={(id) => setTab(id as PanelTab)}
          ariaLabel="Designer panel sections"
        />
        <IconButton icon="close" label="Close the designer panel" onClick={onClose} />
      </header>
      <div className="dl-side-panel-body">{tab === 'toolbox' ? toolbox : inspector}</div>
    </aside>
  );
}
