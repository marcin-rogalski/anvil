import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { SchemaForm, type JsonSchemaNode } from './SchemaForm';

const matrixSchema = z.object({
  title: z.string().describe('The display title'),
  mode: z.enum(['fast', 'balanced', 'calm']).meta({ ui: { order: 0 } }),
  notes: z.string().meta({ ui: { widget: 'textarea' } }),
  port: z.number().min(1).max(65535),
  enabled: z.boolean(),
  homepage: z.url(),
  dueDate: z.iso.date(),
  apiKey: z.string().meta({ ui: { widget: 'secret', width: 'half' } }),
  retryCount: z
    .number()
    .optional()
    .meta({ ui: { width: 'half' } }),
  tags: z.array(z.string()),
  server: z.object({ host: z.string(), region: z.string().optional() }).describe('Where it runs'),
});

type MatrixValues = z.infer<typeof matrixSchema>;

const validValues: MatrixValues = {
  title: 'Sensor bridge',
  mode: 'fast',
  notes: 'Bridge notes',
  port: 8080,
  enabled: true,
  homepage: 'https://example.com',
  dueDate: '2026-12-06',
  apiKey: 'key-reference',
  retryCount: 3,
  tags: ['alpha'],
  server: { host: 'localhost', region: undefined },
};

describe('SchemaForm', () => {
  it('renders the right control for every supported type', () => {
    render(<SchemaForm schema={matrixSchema} initialValues={validValues} />);
    expect(screen.getByLabelText('Title', { exact: false })).toHaveValue('Sensor bridge');
    expect(screen.getByText('The display title')).toBeInTheDocument();
    expect(screen.getByLabelText('Mode', { exact: false })).toHaveDisplayValue('fast');
    expect(screen.getByLabelText('Notes', { exact: false }).tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText('Port', { exact: false })).toHaveAttribute('type', 'number');
    expect(screen.getByLabelText('Port', { exact: false })).toHaveAttribute('min', '1');
    expect(screen.getByLabelText('Port', { exact: false })).toHaveAttribute('max', '65535');
    expect(screen.getByRole('switch', { name: 'Enabled' })).toBeInTheDocument();
    expect(screen.getByLabelText('Homepage', { exact: false })).toHaveAttribute('type', 'url');
    expect(screen.getByLabelText('Due date', { exact: false })).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Api key', { exact: false })).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Retry count', { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText('Host', { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText('Region', { exact: false })).toBeInTheDocument();
  });

  it('groups nested objects under their description', () => {
    const { container } = render(<SchemaForm schema={matrixSchema} initialValues={validValues} />);
    const group = container.querySelector('.anvil-schema-group');
    expect(group).not.toBeNull();
    expect(group?.querySelector('legend')).toHaveTextContent('Server');
    expect(group?.textContent).toContain('Where it runs');
  });

  it('honours the ui order and width hints', () => {
    const { container } = render(<SchemaForm schema={matrixSchema} initialValues={validValues} />);
    const fields = container.querySelectorAll('.anvil-schema-form-field');
    expect(fields[0]?.textContent).toContain('Mode');
    const secretField = screen
      .getByLabelText('Api key', { exact: false })
      .closest('.anvil-schema-form-field');
    expect(secretField).toHaveAttribute('data-width', 'half');
  });

  it('edits arrays of scalars row by row', async () => {
    render(<SchemaForm schema={matrixSchema} initialValues={validValues} />);
    expect(screen.getByDisplayValue('alpha')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add Tags' }));
    expect(screen.getAllByDisplayValue('')).toHaveLength(2);
  });

  it('shows a validation error when a changed field breaks the schema', async () => {
    render(<SchemaForm schema={matrixSchema} initialValues={validValues} />);
    const port = screen.getByLabelText('Port', { exact: false });
    await userEvent.clear(port);
    await userEvent.type(port, '0');
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it('refuses an invalid submit and reports every issue', async () => {
    const onSubmit = vi.fn();
    render(
      <SchemaForm
        schema={matrixSchema}
        initialValues={{ ...validValues, port: 0 }}
        onSubmit={onSubmit}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it('submits parsed values when the schema accepts them', async () => {
    const onSubmit = vi.fn();
    render(<SchemaForm schema={matrixSchema} initialValues={validValues} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith(validValues);
  });

  it('cancels back to the initial values', async () => {
    const onCancel = vi.fn();
    render(
      <SchemaForm
        schema={matrixSchema}
        initialValues={validValues}
        onCancel={onCancel}
        onSubmit={() => {}}
      />,
    );
    await userEvent.type(screen.getByLabelText('Title', { exact: false }), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByLabelText('Title', { exact: false })).toHaveValue('Sensor bridge');
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

const settingsSchema: JsonSchemaNode = {
  type: 'object',
  required: ['baseUrl'],
  properties: {
    baseUrl: { type: 'string', format: 'uri', description: 'Where the bridge listens' },
    mode: { type: 'string', enum: ['fast', 'calm'] },
    timeoutMs: { type: 'number' },
    verbose: { type: 'boolean' },
  },
};

describe('SchemaForm in jsonSchema mode', () => {
  it('renders the controls the serialised schema describes', () => {
    render(
      <SchemaForm
        jsonSchema={settingsSchema}
        initialValues={{ baseUrl: 'http://localhost:9999', mode: 'fast' }}
      />,
    );
    expect(screen.getByLabelText('Base url', { exact: false })).toHaveAttribute('type', 'url');
    expect(screen.getByText('Where the bridge listens')).toBeInTheDocument();
    expect(screen.getByLabelText('Mode', { exact: false })).toHaveDisplayValue('fast');
    expect(screen.getByLabelText('Timeout ms', { exact: false })).toHaveAttribute('type', 'number');
    expect(screen.getByRole('switch', { name: 'Verbose' })).toBeInTheDocument();
  });

  it('submits without client validation: the save usecase owns it', async () => {
    const onSubmit = vi.fn();
    render(<SchemaForm jsonSchema={settingsSchema} initialValues={{}} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledWith({});
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
  });

  it('refuses to render without a schema from either source', () => {
    expect(() => render(<SchemaForm />)).toThrow('either a zod schema or a jsonSchema');
  });
});
