import { useState } from 'react';
import { Button, Input, Select, Textarea } from '@anvil/ui';
import type { HttpFieldType, Trigger } from '@anvil/sdk';
import {
  defaultTriggerFor,
  describeCron,
  parseFilter,
  recordToRows,
  rowsToRecord,
  TRIGGER_KINDS,
} from './triggerEditing';
import type { HttpFieldRow, TriggerKind } from './triggerEditing';

type EventTrigger = Extract<Trigger, { kind: 'event' }>;
type HttpTrigger = Extract<Trigger, { kind: 'http' }>;
type CronTrigger = Extract<Trigger, { kind: 'cron' }>;
type OnceTrigger = Extract<Trigger, { kind: 'once' }>;

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const HTTP_FIELD_TYPES = ['string', 'number', 'boolean'] as const;

// The editor edits the working document live: every valid keystroke lands in the flow,
// and the save gate stays the authority on what a valid document is.
export function TriggerEditor({
  trigger,
  onChange,
}: {
  trigger: Trigger;
  onChange: (trigger: Trigger) => void;
}) {
  return (
    <div className="designer-trigger-editor">
      <Select
        label="Kind"
        value={trigger.kind}
        onChange={(value) => onChange(defaultTriggerFor(value as TriggerKind))}
        options={TRIGGER_KINDS.map((kind) => ({ value: kind, label: kind }))}
      />
      {trigger.kind === 'event' ? <EventFields trigger={trigger} onChange={onChange} /> : null}
      {trigger.kind === 'http' ? <HttpFields trigger={trigger} onChange={onChange} /> : null}
      {trigger.kind === 'cron' ? <CronFields trigger={trigger} onChange={onChange} /> : null}
      {trigger.kind === 'once' ? <OnceFields trigger={trigger} onChange={onChange} /> : null}
      {trigger.kind === 'manual' ? (
        <p className="designer-trigger-note">A manual flow starts only when you run it.</p>
      ) : null}
    </div>
  );
}

function EventFields({
  trigger,
  onChange,
}: {
  trigger: EventTrigger;
  onChange: (trigger: Trigger) => void;
}) {
  const [filterText, setFilterText] = useState(() =>
    trigger.filter === undefined ? '' : JSON.stringify(trigger.filter, null, 2),
  );
  const parsed = parseFilter(filterText);
  return (
    <>
      <Input
        label="Event type"
        required
        placeholder="my.extension.event"
        description="The type registry checks it when an event is emitted; the designer cannot list registered types yet."
        error={trigger.type.trim().length === 0 ? 'a type is required' : undefined}
        value={trigger.type}
        onChange={(type) => onChange({ ...trigger, type })}
      />
      <Textarea
        label="Filter (JSON)"
        rows={5}
        placeholder='{"field": "value"}'
        description="Only events whose payload matches every key here start the flow."
        error={parsed.error}
        value={filterText}
        onChange={(text) => {
          setFilterText(text);
          const next = parseFilter(text);
          if (next.error === undefined) {
            onChange({ ...trigger, filter: next.value });
          }
        }}
      />
    </>
  );
}

function HttpFields({
  trigger,
  onChange,
}: {
  trigger: HttpTrigger;
  onChange: (trigger: Trigger) => void;
}) {
  return (
    <>
      <Select
        label="Method"
        value={trigger.method}
        onChange={(value) => onChange({ ...trigger, method: value as HttpTrigger['method'] })}
        options={HTTP_METHODS}
      />
      <Input
        label="Path"
        required
        placeholder="/hooks/my-endpoint"
        description="The route the app serves this flow on."
        error={trigger.path.startsWith('/') ? undefined : 'the path must start with /'}
        value={trigger.path}
        onChange={(path) => onChange({ ...trigger, path })}
      />
      <FieldRows
        label="Query"
        rows={recordToRows(trigger.query)}
        onChange={(rows) => onChange({ ...trigger, query: rowsToRecord(rows) })}
      />
      <FieldRows
        label="Headers"
        rows={recordToRows(trigger.headers)}
        onChange={(rows) => onChange({ ...trigger, headers: rowsToRecord(rows) })}
      />
      <FieldRows
        label="Body"
        rows={recordToRows(trigger.body)}
        onChange={(rows) => onChange({ ...trigger, body: rowsToRecord(rows) })}
      />
    </>
  );
}

function CronFields({
  trigger,
  onChange,
}: {
  trigger: CronTrigger;
  onChange: (trigger: Trigger) => void;
}) {
  const description = describeCron(trigger.cron);
  return (
    <>
      <Input
        label="Cron expression"
        required
        placeholder="minute hour day month weekday"
        description="Five fields at minute granularity, or six with seconds first. Stars, lists (a,b), ranges (a-b) and steps (a-b/n) are supported."
        error={trigger.cron.trim().length === 0 ? 'an expression is required' : undefined}
        value={trigger.cron}
        onChange={(cron) => onChange({ ...trigger, cron })}
      />
      <p className="designer-trigger-preview" role="status">
        {description ??
          (trigger.cron.trim().length === 0 ? '' : 'no plain-words preview for this expression')}
      </p>
      <TzField tz={trigger.tz} onChange={(tz) => onChange({ ...trigger, tz })} />
    </>
  );
}

function OnceFields({
  trigger,
  onChange,
}: {
  trigger: OnceTrigger;
  onChange: (trigger: Trigger) => void;
}) {
  const invalid = trigger.once.trim().length > 0 && Number.isNaN(Date.parse(trigger.once));
  return (
    <>
      <Input
        label="Instant"
        type="datetime-local"
        required
        description="The flow fires once at this wall-clock time, in the zone below."
        error={invalid ? 'not a valid date and time' : undefined}
        value={trigger.once}
        onChange={(once) => onChange({ ...trigger, once })}
      />
      <TzField tz={trigger.tz} onChange={(tz) => onChange({ ...trigger, tz })} />
    </>
  );
}

function TzField({
  tz,
  onChange,
}: {
  tz: string | undefined;
  onChange: (tz: string | undefined) => void;
}) {
  return (
    <Input
      label="Time zone"
      placeholder="UTC"
      description="IANA zone the schedule reads against; empty means the host's zone."
      value={tz ?? ''}
      onChange={(value) => onChange(value.trim().length === 0 ? undefined : value.trim())}
    />
  );
}

function FieldRows({
  label,
  rows,
  onChange,
}: {
  label: string;
  rows: HttpFieldRow[];
  onChange: (rows: HttpFieldRow[]) => void;
}) {
  const patchRow = (index: number, patch: Partial<HttpFieldRow>): void => {
    onChange(rows.map((row, current) => (current === index ? { ...row, ...patch } : row)));
  };
  return (
    <div className="designer-field-rows">
      <span className="designer-field-rows-title">{label} fields</span>
      {rows.length === 0 ? (
        <p className="designer-field-rows-empty">none declared</p>
      ) : (
        rows.map((row, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: controlled rows carry no state of their own; position is their identity
          <div className="designer-field-row" key={index}>
            <Input
              ariaLabel={`${label} field name, row ${index + 1}`}
              placeholder="name"
              value={row.name}
              onChange={(name) => patchRow(index, { name })}
            />
            <Select
              ariaLabel={`${label} field type, row ${index + 1}`}
              value={row.type}
              onChange={(type) => patchRow(index, { type: type as HttpFieldType })}
              options={HTTP_FIELD_TYPES}
            />
            <Button
              variant="ghost"
              ariaLabel={`remove ${label} field row ${index + 1}`}
              onClick={() => onChange(rows.filter((_, current) => current !== index))}
            >
              ×
            </Button>
          </div>
        ))
      )}
      <Button variant="secondary" onClick={() => onChange([...rows, { name: '', type: 'string' }])}>
        Add {label.toLowerCase()} field
      </Button>
    </div>
  );
}
