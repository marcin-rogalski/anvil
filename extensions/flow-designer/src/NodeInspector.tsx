import { Button, Input, SchemaForm, Select, Toggle } from '@anvil/ui';
import type { JsonSchemaNode } from '@anvil/ui';
import type { Flow, FlowNode } from '@anvil/sdk';
import {
  defaultParamsFor,
  isBindingValid,
  missingProvides,
  paramsForForm,
  parseNameList,
  suppliedInputsFor,
  withoutSuppliedInputs,
} from './flowEditing';
import type { CapabilityEntry } from './flowEditing';

export function NodeInspector({
  flow,
  node,
  capabilities,
  onPatch,
  onRemove,
  onClose,
}: {
  flow: Flow;
  node: FlowNode;
  capabilities: readonly CapabilityEntry[];
  onPatch: (patch: Partial<FlowNode>) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const bindingMode = node.binding !== undefined;
  const capability = capabilities.find((entry) => entry.id === node.capability);
  // The channel carries the schema as serialised JSON; the form renders that shape.
  const inputSchema = capability?.inputSchema as JsonSchemaNode | undefined;
  const supplied = suppliedInputsFor(flow, node.id);
  const missing = missingProvides(flow, node.id);

  const setBindingMode = (checked: boolean): void => {
    // The graph service demands exactly one source: switching modes moves the node
    // from one to the other, never holds both.
    if (checked) {
      onPatch({ capability: undefined, binding: node.binding ?? '$input.' });
    } else if (capabilities.length > 0) {
      onPatch({ binding: undefined, capability: node.capability ?? capabilities[0]?.id });
    }
  };

  const changeCapability = (id: string): void => {
    const next = capabilities.find((entry) => entry.id === id);
    onPatch({ capability: id, params: defaultParamsFor(next?.inputSchema) });
  };

  return (
    <div className="dl-inspector">
      <div className="dl-inspector-head">
        <h3 className="dl-inspector-title">{node.id}</h3>
        <span className="designer-mono">{node.capability ?? node.binding ?? 'step'}</span>
      </div>
      <span className="designer-inspector-actions">
        <Button variant="secondary" onClick={onRemove}>
          Remove
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </span>
      <Toggle
        label="Dynamic binding"
        description="Resolve the node's capability at run time from a path instead of naming it here."
        checked={bindingMode}
        onChange={setBindingMode}
        disabled={!bindingMode && capabilities.length === 0}
      />
      {bindingMode ? (
        <Input
          label="Binding"
          value={node.binding ?? ''}
          onChange={(value) => onPatch({ binding: value })}
          placeholder="$input.modelRef"
          error={
            node.binding !== undefined && !isBindingValid(node.binding)
              ? 'expected a path like $input.modelRef'
              : undefined
          }
          description="Resolved at run time: $input.* walks the node's incoming data, $fact.* walks the triggering fact."
        />
      ) : (
        <>
          <Select
            label="Capability"
            value={node.capability ?? ''}
            onChange={changeCapability}
            options={capabilities.map((entry) => ({ value: entry.id, label: entry.id }))}
            placeholder="Pick a capability"
          />
          {inputSchema === undefined ? (
            <p className="designer-inspector-note">
              {node.capability === undefined
                ? 'Pick a capability to edit its parameters.'
                : 'This capability carries no schema the form can render.'}
            </p>
          ) : (
            <SchemaForm
              key={`${node.id}:${node.capability ?? ''}`}
              jsonSchema={withoutSuppliedInputs(inputSchema, supplied)}
              initialValues={paramsForForm(node.params, supplied)}
              onSubmit={(values) => onPatch({ params: values })}
              submitLabel="Apply params"
            />
          )}
          {supplied.length > 0 ? (
            <p className="designer-inspector-note">
              Supplied by edges, not by the form: {supplied.join(', ')}
            </p>
          ) : null}
        </>
      )}
      <Input
        label="Provides"
        value={(node.provides ?? []).join(', ')}
        onChange={(value) => onPatch({ provides: parseNameList(value) })}
        placeholder="modelRef"
        description="Blackboard keys this node publishes; comma-separated."
      />
      <Input
        label="Consumes"
        value={(node.consumes ?? []).join(', ')}
        onChange={(value) => onPatch({ consumes: parseNameList(value) })}
        placeholder="modelRef"
        description="Blackboard keys this node needs; comma-separated."
        error={missing.length > 0 ? `no node provides: ${missing.join(', ')}` : undefined}
      />
    </div>
  );
}
