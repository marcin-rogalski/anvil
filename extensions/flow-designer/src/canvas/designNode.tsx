import { useState } from 'react';
import type { ComponentType } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import {
  Handle,
  Position,
  useNodeConnections,
  useNodeId,
  useUpdateNodeInternals,
} from '@xyflow/react';
import { Icon } from '@anvil/ui';
import { WHOLE_HANDLE } from '../connections';
import { useLinkDrag } from './linkDrag';

export type NodeKind = 'start' | 'step' | 'end';

export interface DesignNodeData extends Record<string, unknown> {
  readonly kind: NodeKind;
  readonly label: string;
  readonly detail: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly linkedInputs: readonly string[];
  readonly linkedOutputs: readonly string[];
  readonly isExpanded: boolean;
}

export type DesignNode = Node<DesignNodeData, 'design'>;

/** The fold state of one card: React Flow re-reads its dots only when told, so the follow
 * loop keeps the links on the dots frame by frame while the card folds. */
export function useFoldedFields(nodeId: string, initialExpanded: boolean): [boolean, () => void] {
  const [isExpanded, setIsExpanded] = useState(initialExpanded);
  const updateNodeInternals = useUpdateNodeInternals();
  const toggleFields = (): void => {
    setIsExpanded((current) => !current);
    const startedAt = performance.now();
    const follow = (): void => {
      updateNodeInternals(nodeId);
      if (performance.now() - startedAt < FOLD_MS + 50) requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  };
  return [isExpanded, toggleFields];
}

export interface PortProps {
  readonly type: 'target' | 'source';
  readonly id: string;
  readonly topPx: number;
  readonly isLinked: boolean;
  readonly isGroup: boolean;
  readonly isStacked: boolean;
  /** The fields this dot stands for: all of its side while folded, its own field when open. */
  readonly fieldIds: readonly string[];
}

// Geometry and timing shared with designNode.css, so a dot sits on its row's centre.
const HEAD_PX = 44;
const ROW_PX = 22;
const FOLD_MS = 220;

// A node folds only when a side has more than one field to gather into one point.
function canFoldFields(data: Pick<DesignNodeData, 'inputs' | 'outputs'>): boolean {
  return Math.max(data.inputs.length, data.outputs.length) > 1;
}

/** A node as the designer draws it, on the canvas and in the menu alike. */
export function NodeCard({
  data,
  isSelected,
  isExpanded,
  onToggleFields,
  Port,
}: {
  data: DesignNodeData;
  isSelected: boolean;
  isExpanded: boolean;
  onToggleFields: () => void;
  Port: ComponentType<PortProps>;
}) {
  const isFoldable = canFoldFields(data);
  const isOpen = isExpanded || !isFoldable;
  const rowCount = Math.max(data.inputs.length, data.outputs.length);
  const rows = Array.from({ length: rowCount }, (_, index) => ({
    input: data.inputs[index],
    output: data.outputs[index],
  }));
  const listPorts = (
    type: PortProps['type'],
    names: readonly string[],
    linked: readonly string[],
  ) =>
    names.map((name, index) => (
      <Port
        key={`${type}-${name}`}
        type={type}
        id={name}
        topPx={isOpen ? HEAD_PX + index * ROW_PX + ROW_PX / 2 : HEAD_PX / 2}
        isLinked={isOpen ? linked.includes(name) : linked.length > 0}
        isGroup={!isOpen && names.length > 1}
        isStacked={!isOpen && index > 0}
        fieldIds={isOpen ? [name] : names}
      />
    ));
  return (
    <div
      className={joinClassNames(
        'dv-card',
        `is-${data.kind}`,
        isOpen && 'is-expanded',
        isSelected && 'is-selected',
      )}
    >
      <div className="dv-card-head">
        <span className="dv-grip">
          <Icon name="grip" size={14} />
        </span>
        {data.kind === 'step' ? null : (
          <span className="dv-glyph">
            <Icon name={data.kind === 'start' ? 'pulse' : 'stop'} size={12} />
          </span>
        )}
        <span className="dv-card-title">
          <span className="dv-label">{data.label}</span>
          <span className="dv-detail">{data.detail}</span>
        </span>
        {isFoldable ? (
          <button
            type="button"
            className="dv-fields-toggle nodrag"
            aria-expanded={isOpen}
            aria-label={`Fields of ${data.label}`}
            onClick={onToggleFields}
          >
            <Icon name="chevron" size={12} />
          </button>
        ) : null}
      </div>
      {rowCount === 0 ? null : (
        <div className="dv-card-fields" inert={!isOpen} aria-hidden={!isOpen}>
          <div className="dv-card-fields-inner">
            {rows.map((row) => (
              <div key={`${row.input ?? ''}|${row.output ?? ''}`} className="dv-card-row">
                <span className="dv-field-name">{row.input}</span>
                {/* The whole-output dot carries no field name of its own. */}
                <span className="dv-field-name is-out">
                  {row.output === WHOLE_HANDLE ? '' : row.output}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {listPorts('target', data.inputs, data.linkedInputs)}
      {listPorts('source', data.outputs, data.linkedOutputs)}
    </div>
  );
}

export function CanvasNode({ id, data, selected }: NodeProps<DesignNode>) {
  const [isExpanded, toggleFields] = useFoldedFields(id, data.isExpanded);
  const connections = useNodeConnections();
  const linkedInputs = connections
    .filter((connection) => connection.target === id)
    .map((connection) => connection.targetHandle ?? '');
  const linkedOutputs = connections
    .filter((connection) => connection.source === id)
    .map((connection) => connection.sourceHandle ?? '');
  return (
    <NodeCard
      data={{ ...data, linkedInputs, linkedOutputs }}
      isSelected={selected}
      isExpanded={isExpanded}
      onToggleFields={toggleFields}
      Port={HandlePort}
    />
  );
}

export function HandlePort(props: PortProps) {
  const nodeId = useNodeId();
  const startLinkDrag = useLinkDrag();
  const isInteractive = !props.isStacked && nodeId !== null;
  return (
    <Handle
      type={props.type}
      id={props.id}
      position={props.type === 'target' ? Position.Left : Position.Right}
      isConnectable={false}
      className={joinClassNames(getPortClassName(props), isInteractive && 'is-interactive')}
      style={{ top: props.topPx }}
      data-field-ids={props.fieldIds.join(' ')}
      onPointerDown={
        isInteractive && nodeId !== null
          ? (event) => startLinkDrag(event, { nodeId, type: props.type, fieldIds: props.fieldIds })
          : undefined
      }
    />
  );
}

export function MenuPort(props: PortProps) {
  return <span className={getPortClassName(props)} style={{ top: props.topPx }} />;
}

export function getPortClassName({ type, isLinked, isGroup, isStacked }: PortProps): string {
  return joinClassNames(
    'dv-port',
    type === 'target' ? 'is-in' : 'is-out',
    !isLinked && 'is-unlinked',
    isGroup && 'is-group',
    isStacked && 'is-stacked',
  );
}

function joinClassNames(...names: ReadonlyArray<string | false>): string {
  return names.filter((name) => name !== false).join(' ');
}
