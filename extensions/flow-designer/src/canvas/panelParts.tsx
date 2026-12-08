import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Input } from '@anvil/ui';
import type { ButtonSize } from '@anvil/ui';
import { groupCapabilities } from '../flowEditing';
import { CAPABILITY_ENTRIES } from './canvasFixtures';
import { CanvasDropContext, CanvasDropZone } from './canvasDrop';
import type { DesignNodeData } from './designNode';

export const PALETTE_GROUPS = groupCapabilities(CAPABILITY_ENTRIES);

export const noop = (): void => {};

export function DropZoneScope({ children }: { children: ReactNode }) {
  const [dropZone] = useState(() => new CanvasDropZone());
  return <CanvasDropContext value={dropZone}>{children}</CanvasDropContext>;
}

export function FlowSearch() {
  return (
    <div className="designer-filters">
      <Input label="Search" type="search" placeholder="Name or id" value="" onChange={noop} />
    </div>
  );
}

export function FlowActions({
  size = 'md',
  onRun = noop,
}: {
  size?: ButtonSize | undefined;
  onRun?: (() => void) | undefined;
}) {
  return (
    <div className="designer-trigger-actions">
      <Button variant="primary" size={size} onClick={onRun}>
        Run now
      </Button>
      <Button variant="secondary" size={size} disabled onClick={noop}>
        Save
      </Button>
    </div>
  );
}

export function NodeFieldsInspector({ node }: { node: DesignNodeData }) {
  return (
    <div className="dl-inspector">
      <div className="dl-inspector-head">
        <h3 className="dl-inspector-title">{node.label}</h3>
        <span className="designer-mono">{node.detail}</span>
      </div>
      {node.inputs.length === 0 ? null : (
        <section className="dl-inspector-section">
          <h4 className="designer-section-title">Inputs</h4>
          {node.inputs.map((name) => (
            <Input
              key={name}
              label={name}
              value=""
              placeholder="A value, or a link"
              onChange={noop}
            />
          ))}
        </section>
      )}
      {node.outputs.length === 0 ? null : (
        <section className="dl-inspector-section">
          <h4 className="designer-section-title">Outputs</h4>
          <ul className="dl-inspector-outputs">
            {node.outputs.map((name) => (
              <li key={name} className="designer-mono">
                {name}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The shell's dialog drawn inside its frame: the frame stands for the window it covers. */
export function FramedDialog({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="presentation" className="anvil-dialog-backdrop design-framed-backdrop">
      <div role="dialog" aria-label={title} className="anvil-dialog" data-placement="center">
        <header className="anvil-dialog-header">
          <h2 className="anvil-dialog-title">{title}</h2>
        </header>
        <div className="anvil-dialog-body">{children}</div>
      </div>
    </div>
  );
}
