import { useContext, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { XYPosition } from '@xyflow/react';
import { Icon, Tooltip } from '@anvil/ui';
import type { CapabilityEntry, CapabilityGroup } from '../flowEditing';
import { CanvasDropContext } from './canvasDrop';
import { MenuPort, NodeCard } from './designNode';
import { createCapabilityNodeData } from './fragments';

const DRAG_THRESHOLD_PX = 4;

export function DesignPalette({
  groups,
  isExpanded = false,
  initiallyCollapsed = [],
}: {
  groups: readonly CapabilityGroup[];
  isExpanded?: boolean | undefined;
  initiallyCollapsed?: readonly string[] | undefined;
}) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set(initiallyCollapsed));
  const toggleGroup = (namespace: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(namespace)) next.delete(namespace);
      else next.add(namespace);
      return next;
    });
  return (
    <div className="designer-palette">
      {groups.map((group) => {
        const isOpen = !collapsed.has(group.namespace);
        const listId = `palette-${group.namespace}`;
        return (
          <section key={group.namespace} className="designer-palette-group">
            <button
              type="button"
              className="dp-group-toggle"
              aria-expanded={isOpen}
              aria-controls={listId}
              onClick={() => toggleGroup(group.namespace)}
            >
              <span className="dp-group-chevron">
                <Icon name="chevron" size={12} />
              </span>
              <span className="designer-palette-namespace">{group.namespace}</span>
              <span className="dp-group-count">{group.capabilities.length}</span>
            </button>
            {isOpen ? (
              <div id={listId} className="dp-group-entries">
                {group.capabilities.map((capability) => (
                  <Tooltip key={capability.id} content={capability.description} side="right">
                    <PaletteItem capability={capability} isInitiallyExpanded={isExpanded} />
                  </Tooltip>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

interface PointerGrab {
  readonly start: XYPosition;
  readonly offset: XYPosition;
  readonly widthPx: number;
}

// Pointer events, not native drag and drop: a sandboxed frame, such as a chat visual,
// does not deliver native drag events to the page.
function PaletteItem({
  capability,
  isInitiallyExpanded,
}: {
  capability: CapabilityEntry;
  isInitiallyExpanded: boolean;
}) {
  const dropZone = useContext(CanvasDropContext);
  const [isExpanded, setIsExpanded] = useState(isInitiallyExpanded);
  const [ghostAt, setGhostAt] = useState<(XYPosition & { readonly widthPx: number }) | undefined>(
    undefined,
  );
  const grab = useRef<PointerGrab | undefined>(undefined);
  const data = createCapabilityNodeData(capability, []);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || (event.target as Element).closest('button') !== null) return;
    const card = event.currentTarget.getBoundingClientRect();
    grab.current = {
      start: { x: event.clientX, y: event.clientY },
      offset: { x: event.clientX - card.left, y: event.clientY - card.top },
      widthPx: card.width,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const current = grab.current;
    if (current === undefined) return;
    const moved = Math.hypot(event.clientX - current.start.x, event.clientY - current.start.y);
    if (ghostAt === undefined && moved < DRAG_THRESHOLD_PX) return;
    setGhostAt({
      x: event.clientX - current.offset.x,
      y: event.clientY - current.offset.y,
      widthPx: current.widthPx,
    });
  };
  const endGrab = (): void => {
    grab.current = undefined;
    setGhostAt(undefined);
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>): void => {
    if (ghostAt !== undefined) {
      dropZone?.dropCapabilityAt(capability.id, { x: event.clientX, y: event.clientY }, ghostAt);
    }
    endGrab();
  };

  const card = (
    <NodeCard
      data={data}
      isSelected={false}
      isExpanded={isExpanded}
      onToggleFields={() => setIsExpanded((current) => !current)}
      Port={MenuPort}
    />
  );
  return (
    <div
      className={ghostAt === undefined ? 'dp-item' : 'dp-item is-lifted'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={endGrab}
    >
      {card}
      {ghostAt === undefined ? null : (
        <div
          className="dp-ghost"
          style={{ left: ghostAt.x, top: ghostAt.y, width: ghostAt.widthPx }}
        >
          {card}
        </div>
      )}
    </div>
  );
}
