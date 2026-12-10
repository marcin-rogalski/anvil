import { useState } from 'react';
import {
  Button,
  Card,
  ChoiceGroup,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  List,
  ListItem,
  MarkdownText,
  Message,
  MessageEvent,
  Notice,
  NumberField,
  ProgressBar,
  SchemaForm,
  Select,
  SettingsGroup,
  SettingsRow,
  SidebarItem,
  SidebarSection,
  Skeleton,
  Spinner,
  StatusChip,
  SurfaceHeader,
  SurfaceTabs,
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

const MARKDOWN_REPLY = `## Overnight digest

**Two deploys** finished; the sensor bridge *restarted* once.

- the price engine
- \`anvil flows list\`

> Watch the log after 04:00.

\`\`\`sh
anvil flows list
\`\`\`

Read the [runbook](https://example.com/runbook) for the steps.`;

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
  const [surface, setSurface] = useState('chat');
  const [thread, setThread] = useState('digest');
  const [inspectorTab, setInspectorTab] = useState('log');
  const [density, setDensity] = useState('comfortable');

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
            <Button size="sm" variant="ghost">
              Later
            </Button>
            <Button size="sm" variant="primary">
              Decide
            </Button>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Icon buttons</h2>
          <div className="anvil-gallery-row">
            <IconButton icon="inspector" label="Inspector" shortcut="⌥⌘I" />
            <IconButton icon="inspector" label="Inspector open" pressed />
            <IconButton icon="shield" label="Approvals" badge={2} />
            <IconButton icon="copy" label="Copy" disabled />
            <IconButton icon="search" label="Search" />
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Surface tabs</h2>
          <SurfaceTabs
            tabs={[
              { id: 'chat', label: 'Chat', icon: 'chat' },
              { id: 'sensor-notes', label: 'Sensor notes', icon: 'webhook' },
              { id: 'blocks', label: 'Blocks', icon: 'blocks' },
            ]}
            value={surface}
            onChange={setSurface}
          />
          <p className="anvil-gallery-note">Selected: {surface}</p>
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
            <Tag tone="attention">waiting</Tag>
          </div>
          <div className="anvil-gallery-row">
            <StatusChip tone="success">MCP ready</StatusChip>
            <StatusChip tone="accent">Streaming</StatusChip>
            <StatusChip tone="attention">1 approval waiting</StatusChip>
            <StatusChip tone="danger" icon="alert">
              Listener stopped
            </StatusChip>
            <StatusChip>Idle</StatusChip>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Sidebar & surface header</h2>
          <div className="anvil-gallery-surface">
            <nav className="anvil-gallery-sidebar" aria-label="Chat threads">
              <SidebarSection
                title="Threads"
                action={<IconButton icon="plus" label="New thread" shortcut="⌘N" />}
              >
                <SidebarItem
                  label="Morning digest"
                  meta="07:44"
                  current={thread === 'digest'}
                  onSelect={() => setThread('digest')}
                />
                <SidebarItem
                  label="Release notes for v0.2 and the migration guide"
                  meta="Mon"
                  current={thread === 'release'}
                  onSelect={() => setThread('release')}
                />
              </SidebarSection>
            </nav>
            <div className="anvil-gallery-surface-content">
              <SurfaceHeader
                title="Morning digest"
                subtitle="Qwen3 30B, local"
                actions={<IconButton icon="copy" label="Copy the thread" />}
              />
              <Message
                speaker="user"
                author="You"
                time="07:40"
                text="Summarise what happened overnight."
              />
              <MessageEvent source="Webhook note" text="deploy finished" meta="07:42" />
              <Message
                speaker="assistant"
                author="Qwen3 30B"
                time="Now"
                text={'Two deploys finished overnight.\n\nThe sensor bridge restarted once'}
                streaming
              />
              <div className="anvil-gallery-col">
                <Skeleton width="72%" />
                <Skeleton width="48%" />
              </div>
            </div>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Markdown</h2>
          <MarkdownText text={MARKDOWN_REPLY} />
          <MarkdownText text={'The digest is **ready'} streaming />
        </section>

        <section className="anvil-gallery-section">
          <h2>Notice & drawer</h2>
          <Notice
            title="An agent is waiting for your decision"
            body="claude-code wants to save and activate the flow “Morning digest”."
            actions={
              <>
                <Button size="sm" variant="ghost">
                  Later
                </Button>
                <Button size="sm" variant="primary">
                  Decide
                </Button>
              </>
            }
          />
          <div className="anvil-gallery-drawer">
            <Drawer
              open
              title="Inspector"
              onClose={() => {}}
              tabs={
                <Tabs
                  ariaLabel="Inspector views"
                  tabs={[
                    { id: 'log', label: 'Log' },
                    { id: 'approvals', label: 'Approvals' },
                    { id: 'flows', label: 'Flows' },
                  ]}
                  value={inspectorTab}
                  onChange={setInspectorTab}
                />
              }
            >
              <Table
                ariaLabel="Recent facts in the drawer"
                columns={factColumns}
                rows={factRows}
                rowKey={(row) => row.id}
              />
            </Drawer>
          </div>
        </section>

        <section className="anvil-gallery-section">
          <h2>Settings</h2>
          <SettingsGroup title="Local model">
            <SettingsRow
              label="Endpoint"
              help="Where the OpenAI-compatible server listens."
              control={<Button size="sm">Test connection</Button>}
            />
            <SettingsRow
              label="Stream replies"
              control={
                <Toggle ariaLabel="Stream replies" checked={streaming} onChange={setStreaming} />
              }
            />
          </SettingsGroup>
          <SettingsGroup title="Density">
            <ChoiceGroup
              legend="Density"
              name="density"
              value={density}
              onChange={setDensity}
              options={[
                { value: 'comfortable', label: 'Comfortable', help: 'More room between rows.' },
                { value: 'compact', label: 'Compact', help: 'More rows on one screen.' },
              ]}
            />
          </SettingsGroup>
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
                <ListItem title="webhook-intake" meta="active" isSelected onSelect={() => {}} />
                <ListItem title="nightly-report" meta="inactive" onSelect={() => {}} />
                <ListItem title="inbox-triage" meta="proposed" onSelect={() => {}} />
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
