import type { DragEvent } from 'react';
import type { JsonSchemaNode } from '@anvil/ui';
import type { CapabilityGroup } from './flowEditing';

// The drag contract between a palette entry and the canvas: the canvas reads the
// capability id on drop and refuses anything that did not come from the palette.
export const CAPABILITY_MIME = 'application/anvil-capability';

export function FlowPalette({
  groups,
  onAddCapability,
}: {
  groups: readonly CapabilityGroup[];
  onAddCapability: (capabilityId: string) => void;
}) {
  const onDragStart = (event: DragEvent<HTMLElement>, capabilityId: string): void => {
    event.dataTransfer.setData(CAPABILITY_MIME, capabilityId);
    event.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="designer-palette">
      {groups.map((group) => (
        <section key={group.namespace} className="designer-palette-group">
          <h3 className="designer-palette-namespace">{group.namespace}</h3>
          {group.capabilities.map((capability) => (
            <button
              key={capability.id}
              type="button"
              className="designer-palette-entry"
              draggable
              onDragStart={(event) => onDragStart(event, capability.id)}
              onClick={() => onAddCapability(capability.id)}
              title={capability.description}
            >
              <span className="designer-palette-name">{capability.id}</span>
              <span className="designer-palette-desc">{capability.description}</span>
              <span className="designer-palette-fields">
                {fieldSummary(capability.inputSchema)}
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

function fieldSummary(inputSchema: unknown): string {
  const properties = (inputSchema as JsonSchemaNode | undefined)?.properties;
  if (properties === undefined) return 'no schema';
  const names = Object.keys(properties);
  return names.length === 0 ? 'no inputs' : names.join(', ');
}
