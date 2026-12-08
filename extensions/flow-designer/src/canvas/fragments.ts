import type { Edge, XYPosition } from '@xyflow/react';
import type { JsonSchemaNode } from '@anvil/ui';
import type { CapabilityEntry } from '../flowEditing';
import { createNodeIdFor } from '../flowEditing';
import { CAPABILITY_ENTRIES, DIGEST_TRIGGER_DETAIL, MANY_FIELDS } from './canvasFixtures';
import type { DesignNode, DesignNodeData, NodeKind } from './designNode';

export interface Fragment {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly nodes: readonly DesignNode[];
  readonly edges: readonly Edge[];
}

interface NodeSpec {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly inputs: readonly string[];
  readonly outputs: readonly string[];
  readonly column: number;
  readonly row: number;
  readonly isSelected?: boolean;
}

interface Link {
  readonly from: string;
  readonly output: string;
  readonly to: string;
  readonly input: string;
}

const COLUMN_PX = 260;
const ROW_PX = 110;

const START: NodeSpec = {
  id: 'start',
  label: 'Start',
  detail: DIGEST_TRIGGER_DETAIL,
  inputs: [],
  outputs: ['payload'],
  column: 0,
  row: 0,
};

function createFragment(
  id: string,
  title: string,
  note: string,
  specs: readonly NodeSpec[],
  links: readonly Link[] = [],
): Fragment {
  const nodes = specs.map((spec) =>
    createDesignNode(spec, { x: spec.column * COLUMN_PX, y: spec.row * ROW_PX }, links),
  );
  const edges: Edge[] = links.map((link) => ({
    id: `${link.from}.${link.output}->${link.to}.${link.input}`,
    source: link.from,
    sourceHandle: link.output,
    target: link.to,
    targetHandle: link.input,
  }));
  return { id, title, note, nodes, edges };
}

function createDesignNode(
  spec: Omit<NodeSpec, 'column' | 'row'>,
  position: XYPosition,
  links: readonly Link[],
): DesignNode {
  return {
    id: spec.id,
    type: 'design',
    position,
    selected: spec.isSelected ?? false,
    deletable: findKindFor(spec) !== 'start',
    data: {
      kind: findKindFor(spec),
      label: spec.label,
      detail: spec.detail,
      inputs: spec.inputs,
      outputs: spec.outputs,
      linkedInputs: links.filter((link) => link.to === spec.id).map((link) => link.input),
      linkedOutputs: links.filter((link) => link.from === spec.id).map((link) => link.output),
      isExpanded: false,
    },
  };
}

/** The face of the node a menu item drops: named the way the designer names a new node. */
export function createCapabilityNodeData(
  capability: CapabilityEntry,
  takenIds: readonly string[],
): DesignNodeData {
  const outputs = listFieldNames(capability.outputSchema);
  return {
    kind: outputs.length === 0 ? 'end' : 'step',
    label: createNodeIdFor(capability.id, takenIds),
    detail: capability.id,
    inputs: listFieldNames(capability.inputSchema),
    outputs,
    linkedInputs: [],
    linkedOutputs: [],
    isExpanded: false,
  };
}

export function createNodeFromCapability(
  capabilityId: string,
  takenIds: readonly string[],
  position: XYPosition,
): DesignNode | undefined {
  const capability = CAPABILITY_ENTRIES.find((entry) => entry.id === capabilityId);
  if (capability === undefined) return undefined;
  const data = createCapabilityNodeData(capability, takenIds);
  return { id: data.label, type: 'design', position, selected: false, data };
}

function listFieldNames(schema: unknown): readonly string[] {
  return Object.keys((schema as JsonSchemaNode | undefined)?.properties ?? {});
}

function findKindFor(spec: Pick<NodeSpec, 'inputs' | 'outputs'>): NodeKind {
  if (spec.inputs.length === 0) return 'start';
  if (spec.outputs.length === 0) return 'end';
  return 'step';
}

function createFanFragment(count: number): Fragment {
  const fields = MANY_FIELDS.slice(0, count);
  return createFragment(
    `fan-${count}`,
    `${count} links`,
    `Every field of one step feeds the next. Folded, the ${count} links meet at one point a side; open, each has its row.`,
    [
      {
        id: 'fetch',
        label: 'fetch',
        detail: 'web.fetch',
        inputs: ['url'],
        outputs: fields,
        column: 0,
        row: 0,
      },
      {
        id: 'store',
        label: 'store',
        detail: 'notes.save',
        inputs: fields,
        outputs: ['note'],
        column: 1,
        row: 0,
      },
    ],
    fields.map((field) => ({ from: 'fetch', output: field, to: 'store', input: field })),
  );
}

export const PANEL_FRAGMENT: Fragment = createFragment(
  'panel',
  'Morning digest',
  'The flow the full panel opens.',
  [
    { ...START, row: 0.5 },
    {
      id: 'fetch',
      label: 'fetch',
      detail: 'web.fetch',
      inputs: ['url'],
      outputs: ['title', 'body'],
      column: 1,
      row: 0.5,
    },
    {
      id: 'summarise',
      label: 'summarise',
      detail: 'text.summarise',
      inputs: ['text'],
      outputs: ['summary'],
      column: 2,
      row: 1,
    },
    {
      id: 'note',
      label: 'note',
      detail: 'notes.append',
      inputs: ['title', 'body'],
      outputs: [],
      column: 3,
      row: 0.5,
    },
  ],
  [
    { from: 'start', output: 'payload', to: 'fetch', input: 'url' },
    { from: 'fetch', output: 'body', to: 'summarise', input: 'text' },
    { from: 'fetch', output: 'title', to: 'note', input: 'title' },
    { from: 'summarise', output: 'summary', to: 'note', input: 'body' },
  ],
);

export const FRAGMENTS: readonly Fragment[] = [
  createFragment('start', 'Start', 'The trigger: out dot only, hollow while nothing is linked.', [
    START,
  ]),
  createFragment('step', 'Step', 'In and out dots; the chevron opens the fields.', [
    {
      id: 'summarise',
      label: 'summarise',
      detail: 'text.summarise',
      inputs: ['text'],
      outputs: ['summary'],
      column: 0,
      row: 0,
    },
  ]),
  createFragment('end', 'End', 'In dots only: a step whose output nothing reads.', [
    {
      id: 'note',
      label: 'note',
      detail: 'notes.append',
      inputs: ['body'],
      outputs: [],
      column: 0,
      row: 0,
    },
  ]),
  createFragment(
    'linked',
    'Linked, one selected',
    'Filled dots once linked; summarise is selected.',
    [
      START,
      {
        id: 'summarise',
        label: 'summarise',
        detail: 'text.summarise',
        inputs: ['text'],
        outputs: ['summary'],
        column: 1,
        row: 0,
        isSelected: true,
      },
      {
        id: 'note',
        label: 'note',
        detail: 'notes.append',
        inputs: ['body'],
        outputs: [],
        column: 2,
        row: 0,
      },
    ],
    [
      { from: 'start', output: 'payload', to: 'summarise', input: 'text' },
      { from: 'summarise', output: 'summary', to: 'note', input: 'body' },
    ],
  ),
  createFanFragment(3),
  createFanFragment(5),
  createFanFragment(9),
];
