import type { ReactNode } from 'react';
import { z, type ZodType } from 'zod';
import { Button } from '../Button/Button';
import { ErrorState } from '../ErrorState/ErrorState';
import { Field } from '../Field/Field';
import { Input } from '../Input/Input';
import { NumberField } from '../NumberField/NumberField';
import { Select } from '../Select/Select';
import { Textarea } from '../Textarea/Textarea';
import { Toggle } from '../Toggle/Toggle';
import { getIn, useSchemaForm } from './useSchemaForm';

/** The `ui:` escape hatch a schema carries per field via `.meta({ ui: {...} })`:
 * widget, order and width. Documented in docs/ui-shell.md. */
export type UiHint = {
  widget?: 'textarea' | 'secret';
  order?: number;
  width?: 'half' | 'full';
};

export type JsonSchemaNode = {
  type?: string;
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  items?: JsonSchemaNode;
  enum?: readonly unknown[];
  format?: string;
  description?: string;
  minimum?: number;
  maximum?: number;
  ui?: UiHint;
};

// A zod schema does not survive the ipc bridge, so the settings surface renders the
// serialised schema and the save usecase validates. This permissive wrapper only feeds
// the state hook: it parses any object, so client-side checks stay the server's alone.
const permissiveSettings: ZodType<Record<string, unknown>> = z.looseObject({});

type FormBridge = {
  values: unknown;
  errors: Record<string, string>;
  setValue: (path: string, value: unknown) => void;
};

const labelFor = (key: string): string => {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const asString = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  return String(value);
};

const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const orderedEntries = (node: JsonSchemaNode): [string, JsonSchemaNode][] => {
  const entries = Object.entries(node.properties ?? {});
  const hasOrder = entries.some(([, child]) => child.ui?.order !== undefined);
  if (!hasOrder) return entries;
  return [...entries].sort(
    (a, b) =>
      (a[1].ui?.order ?? Number.MAX_SAFE_INTEGER) - (b[1].ui?.order ?? Number.MAX_SAFE_INTEGER),
  );
};

const lastSegment = (path: string): string => {
  const segments = path.split('.');
  return segments[segments.length - 1] ?? path;
};

const renderArray = (
  node: JsonSchemaNode,
  path: string,
  label: string,
  description: string | undefined,
  error: string | undefined,
  isRequired: boolean,
  form: FormBridge,
): ReactNode => {
  const raw = getIn(form.values, path);
  const items: unknown[] = Array.isArray(raw) ? raw : [];
  const isNumber = node.items?.type === 'number';
  return (
    <Field id={path} label={label} description={description} error={error} required={isRequired}>
      <div className="anvil-array">
        {items.map((item, index) => (
          // Rows are fully controlled by the values array, so an index key
          // cannot carry stale state, and scalar items have no stable identity.
          // biome-ignore lint/suspicious/noArrayIndexKey: controlled rows, identity-less items
          <div key={index} className="anvil-array-row">
            {isNumber ? (
              <NumberField
                value={asNumber(item)}
                onChange={(next) => form.setValue(`${path}.${index}`, next)}
              />
            ) : (
              <Input
                value={asString(item)}
                onChange={(next) => form.setValue(`${path}.${index}`, next)}
              />
            )}
            <Button
              variant="ghost"
              ariaLabel={`Remove ${label} ${index + 1}`}
              onClick={() =>
                form.setValue(
                  path,
                  items.filter((_, i) => i !== index),
                )
              }
            >
              ×
            </Button>
          </div>
        ))}
        <Button
          variant="ghost"
          onClick={() => form.setValue(path, [...items, isNumber ? undefined : ''])}
        >
          Add {label}
        </Button>
      </div>
    </Field>
  );
};

const renderControl = (
  node: JsonSchemaNode,
  path: string,
  isRequired: boolean,
  form: FormBridge,
): ReactNode => {
  const label = labelFor(lastSegment(path));
  const description = node.description;
  const error = form.errors[path];
  const value = getIn(form.values, path);
  const shared = { label, description, error, required: isRequired };

  if (node.ui?.widget === 'secret') {
    return (
      <Input
        {...shared}
        type="password"
        value={asString(value)}
        onChange={(next) => form.setValue(path, next)}
      />
    );
  }
  if (node.enum !== undefined) {
    return (
      <Select
        {...shared}
        options={node.enum.map((option) => String(option))}
        value={asString(value)}
        onChange={(next) => form.setValue(path, next)}
      />
    );
  }
  if (node.type === 'boolean') {
    return (
      <Toggle
        label={label}
        description={description}
        error={error}
        checked={value === true}
        onChange={(next) => form.setValue(path, next)}
      />
    );
  }
  if (node.type === 'number' || node.type === 'integer') {
    return (
      <NumberField
        {...shared}
        value={asNumber(value)}
        onChange={(next) => form.setValue(path, next)}
        min={node.minimum}
        max={node.maximum}
      />
    );
  }
  if (node.type === 'array') {
    return renderArray(node, path, label, description, error, isRequired, form);
  }
  if (node.type === 'object') {
    return (
      <fieldset className="anvil-schema-group">
        <legend>{label}</legend>
        {description === undefined ? null : (
          <p className="anvil-field-description">{description}</p>
        )}
        <div className="anvil-schema-group-body">{renderFields(node, path, form)}</div>
        {error === undefined ? null : (
          <p className="anvil-field-error" role="alert">
            {error}
          </p>
        )}
      </fieldset>
    );
  }
  if (node.type === 'string') {
    if (node.format === 'uri') {
      return (
        <Input
          {...shared}
          type="url"
          value={asString(value)}
          onChange={(next) => form.setValue(path, next)}
        />
      );
    }
    if (node.format === 'date') {
      return (
        <Input
          {...shared}
          type="date"
          value={asString(value)}
          onChange={(next) => form.setValue(path, next)}
        />
      );
    }
    if (node.ui?.widget === 'textarea') {
      return (
        <Textarea
          {...shared}
          value={asString(value)}
          onChange={(next) => form.setValue(path, next)}
        />
      );
    }
    return (
      <Input {...shared} value={asString(value)} onChange={(next) => form.setValue(path, next)} />
    );
  }
  return <ErrorState message={`Unsupported field "${label}" (type ${node.type ?? 'unknown'})`} />;
};

const renderFields = (node: JsonSchemaNode, basePath: string, form: FormBridge): ReactNode => {
  const required = new Set(node.required ?? []);
  return orderedEntries(node).map(([key, child]) => {
    const path = basePath === '' ? key : `${basePath}.${key}`;
    return (
      <div key={path} className="anvil-schema-form-field" data-width={child.ui?.width}>
        {renderControl(child, path, required.has(key), form)}
      </div>
    );
  });
};

/** Renders a working form from a zod schema or a serialised JSON Schema node —
 * no per-schema UI code. `ui:` hints (widget, order, width) ride the schema via
 * `.meta()`; labels and descriptions come from the key and `.describe()`. In
 * `jsonSchema` mode the server's usecase owns validation; the form shows its reason. */
export function SchemaForm<T extends Record<string, unknown>>({
  schema,
  jsonSchema,
  initialValues,
  onSubmit,
  onCancel,
  submitLabel = 'Save',
  cancelLabel = 'Cancel',
}: {
  schema?: ZodType<T> | undefined;
  jsonSchema?: JsonSchemaNode | undefined;
  initialValues?: T | undefined;
  onSubmit?: ((values: T) => void) | undefined;
  onCancel?: (() => void) | undefined;
  submitLabel?: string | undefined;
  cancelLabel?: string | undefined;
}) {
  if (schema === undefined && jsonSchema === undefined) {
    throw new Error('SchemaForm needs either a zod schema or a jsonSchema');
  }
  const source = (schema ?? permissiveSettings) as ZodType<T>;
  const form = useSchemaForm({ schema: source, initialValues, onSubmit, onCancel });
  const json =
    schema === undefined && jsonSchema !== undefined
      ? jsonSchema
      : (z.toJSONSchema(schema ?? permissiveSettings, { io: 'input' }) as JsonSchemaNode);

  return (
    <form
      className="anvil-schema-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        form.submit();
      }}
    >
      {renderFields(json, '', form)}
      <div className="anvil-schema-form-actions">
        {onCancel === undefined ? null : (
          <Button variant="ghost" onClick={form.cancel}>
            {cancelLabel}
          </Button>
        )}
        <Button variant="primary" type="submit">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
