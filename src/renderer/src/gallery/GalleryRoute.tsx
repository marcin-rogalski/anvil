import { useState } from 'react';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  List,
  ListItem,
  NumberField,
  ProgressBar,
  SchemaForm,
  Select,
  Spinner,
  Table,
  Tabs,
  Tag,
  Textarea,
  ThemeProvider,
  Toggle,
  Tooltip,
  type TableColumn,
  type ThemeName,
} from '@anvil/ui';
import type { ZodType } from 'zod';
import { measurementSchema, settingsSchema, triggerSchema } from './samples';
import './gallery.css';

type FactRow = { id: string; type: string; at: string; status: 'running' | 'done' };

const factRows: readonly FactRow[] = [
  { id: '9f2c1a4e8b7d', type: 'flow.saved', at: '12:04:11', status: 'done' },
  { id: 'b71e02c4aa90', type: 'run.started', at: '12:05:02', status: 'running' },
  { id: 'c33d91f0e218', type: 'run.completed', at: '12:05:09', status: 'done' },
];

const statusTone = { running: 'accent', done: 'success' } as const;

const factColumns: readonly TableColumn<FactRow>[] = [
  { header: 'Type', render: (row) => row.type },
  { header: 'Status', render: (row) => <Tag tone={statusTone[row.status]}>{row.status}</Tag> },
  { header: 'At', render: (row) => <code>{row.at}</code> },
  {
    header: 'Id',
    align: 'right',
    render: (row) => (
      <Tooltip content={row.id}>
        <code>{row.id.slice(0, 6)}</code>
      </Tooltip>
    ),
  },
];

function SampleForm({
  title,
  schema,
}: {
  title: string;
  schema: ZodType<Record<string, unknown>>;
}) {
  const [submitted, setSubmitted] = useState(false);
  return (
    <Card title={title}>
      <SchemaForm
        schema={schema}
        onSubmit={() => setSubmitted(true)}
        onCancel={() => setSubmitted(false)}
      />
      {submitted ? (
        <p className="anvil-gallery-note">Saved — values validated against the schema.</p>
      ) : null}
    </Card>
  );
}

export function GalleryRoute() {
  const [theme, setTheme] = useState<ThemeName>('dark');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [tab, setTab] = useState('facts');
  const [streaming, setStreaming] = useState(true);
  const [model, setModel] = useState('balanced');
  const [timeoutMs, setTimeoutMs] = useState<number | undefined>(30000);
  const [search, setSearch] = useState('');

  return (
    <ThemeProvider theme={theme}>
      <div className="anvil-gallery">
        <header className="anvil-gallery-header">
          <h1>Anvil design system</h1>
          <div className="anvil-gallery-theme">
            <Button
              variant={theme === 'light' ? 'primary' : 'secondary'}
              onClick={() => setTheme('light')}
            >
              Light
            </Button>
            <Button
              variant={theme === 'dark' ? 'primary' : 'secondary'}
              onClick={() => setTheme('dark')}
            >
              Dark
            </Button>
            <Button
              variant={theme === 'high-contrast' ? 'primary' : 'secondary'}
              onClick={() => setTheme('high-contrast')}
            >
              High contrast
            </Button>
          </div>
        </header>

        <section className="anvil-gallery-section">
          <h2>Buttons</h2>
          <div className="anvil-gallery-row">
            <Button variant="primary">Primary</Button>
            <Button>Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button disabled>Disabled</Button>
            <Button loading>Saving</Button>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Form controls</h2>
          <div className="anvil-gallery-col">
            <Input
              label="Search"
              description="Filters the log as you type"
              value={search}
              onChange={setSearch}
              placeholder="fact type…"
            />
            <Input label="Invalid" error="This field is required" value="" onChange={() => {}} />
            <Input label="Disabled" value="read only" onChange={() => {}} disabled />
            <Textarea label="Notes" value="Free-form text" onChange={() => {}} rows={3} />
            <Select
              label="Model"
              value={model}
              onChange={setModel}
              options={['fast', 'balanced', 'calm']}
            />
            <Select
              label="Unset"
              value=""
              onChange={() => {}}
              options={['a', 'b']}
              placeholder="Choose…"
            />
            <NumberField
              label="Timeout"
              value={timeoutMs}
              onChange={setTimeoutMs}
              min={1000}
              max={120000}
              step={1000}
            />
            <Toggle label="Streaming" checked={streaming} onChange={setStreaming} />
            <Toggle label="Disabled on" checked disabled onChange={() => {}} />
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Tags</h2>
          <div className="anvil-gallery-row">
            <Tag>neutral</Tag>
            <Tag tone="accent">running</Tag>
            <Tag tone="success">done</Tag>
            <Tag tone="danger">failed</Tag>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Cards & lists</h2>
          <div className="anvil-gallery-col">
            <Card
              title="Schedules"
              actions={
                <Button variant="ghost" ariaLabel="New schedule">
                  +
                </Button>
              }
            >
              <List ariaLabel="Recent flows">
                <ListItem selected>sensor-bridge</ListItem>
                <ListItem>nightly-report</ListItem>
                <ListItem>inbox-triage</ListItem>
              </List>
            </Card>
            <Card>body without a header</Card>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Table</h2>
          <Table
            ariaLabel="Recent facts"
            columns={factColumns}
            rows={factRows}
            rowKey={(row) => row.id}
          />
          <p className="anvil-gallery-note">Hover the id cell for the full id (tooltip).</p>
        </section>

        <section className="anvil-gallery-section">
          <h2>Tabs</h2>
          <Tabs
            ariaLabel="Demo"
            tabs={[
              { id: 'facts', label: 'Facts' },
              { id: 'runs', label: 'Runs' },
              { id: 'log', label: 'Raw log' },
            ]}
            value={tab}
            onChange={setTab}
          />
          <p className="anvil-gallery-note">Selected: {tab}</p>
        </section>

        <section className="anvil-gallery-section">
          <h2>Dialog & sheet</h2>
          <div className="anvil-gallery-row">
            <Button onClick={() => setDialogOpen(true)}>Open dialog</Button>
            <Button onClick={() => setSheetOpen(true)}>Open sheet</Button>
          </div>
          <Dialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title="Delete flow"
            footer={
              <>
                <Button variant="ghost" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button variant="danger" onClick={() => setDialogOpen(false)}>
                  Delete
                </Button>
              </>
            }
          >
            <p>Deleting removes the flow's active revision. Recorded runs stay in the log.</p>
          </Dialog>
          <Dialog
            open={sheetOpen}
            onClose={() => setSheetOpen(false)}
            title="Flow details"
            placement="side"
          >
            <p>A side-placed dialog — the sheet.</p>
          </Dialog>
        </section>

        <section className="anvil-gallery-section">
          <h2>Progress & status</h2>
          <div className="anvil-gallery-row">
            <Spinner />
            <div className="anvil-gallery-progress">
              <ProgressBar value={60} label="Indexing" />
            </div>
          </div>
          <EmptyState title="No runs yet" hint="Save a flow and trigger it to see runs here" />
          <ErrorState
            title="Run failed"
            message="capability timed out after 30s"
            hint="Raise the timeout in the flow's settings"
          />
        </section>

        <section className="anvil-gallery-section">
          <h2>Schema forms</h2>
          <div className="anvil-gallery-forms">
            <SampleForm title="Extension settings" schema={settingsSchema} />
            <SampleForm title="Schedule trigger" schema={triggerSchema} />
            <SampleForm title="Measurement" schema={measurementSchema} />
          </div>
        </section>
      </div>
    </ThemeProvider>
  );
}
