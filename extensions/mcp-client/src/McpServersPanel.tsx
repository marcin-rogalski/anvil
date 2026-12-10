import { useEffect, useState } from 'react';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';
import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Select,
  SettingsGroup,
  SettingsRow,
  Spinner,
  StatusChip,
  Tag,
  Textarea,
  Toggle,
} from '@anvil/ui';
import './mcp-servers.css';

const EXTENSION_ID = 'mcp.client';

type TrustClass = 'free' | 'gated';

interface StdioServerEntry {
  readonly id: string;
  readonly name: string;
  readonly transport: 'stdio';
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly enabled: boolean;
  readonly class: TrustClass;
}

interface HttpServerEntry {
  readonly id: string;
  readonly name: string;
  readonly transport: 'http';
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly enabled: boolean;
  readonly class: TrustClass;
}

export type ServerEntry = StdioServerEntry | HttpServerEntry;

type ConnectionState =
  | { state: 'connected'; toolCount: number }
  | { state: 'failed'; error: string };

interface ListedServer {
  readonly serverId?: unknown;
  readonly state?: unknown;
  readonly error?: unknown;
  readonly tools?: unknown;
}

function connectionStatesFrom(output: unknown): Record<string, ConnectionState> {
  const servers = (output as { servers?: unknown } | undefined)?.servers;
  if (!Array.isArray(servers)) return {};
  const states: Record<string, ConnectionState> = {};
  for (const entry of servers as ListedServer[]) {
    if (typeof entry.serverId !== 'string') continue;
    if (entry.state === 'connected') {
      const tools = Array.isArray(entry.tools) ? entry.tools.length : 0;
      states[entry.serverId] = { state: 'connected', toolCount: tools };
    } else if (entry.state === 'failed') {
      states[entry.serverId] = {
        state: 'failed',
        error: typeof entry.error === 'string' ? entry.error : 'The server did not answer.',
      };
    }
  }
  return states;
}

type GetSettingsResponse = IpcResponse<'extensions.settings.get'>;

function serversFrom(values: Record<string, unknown> | undefined): ServerEntry[] {
  const servers = values?.servers;
  return Array.isArray(servers) ? (servers as ServerEntry[]) : [];
}

function pairsToText(pairs: Readonly<Record<string, string>>): string {
  return Object.entries(pairs)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

interface ParsedLines {
  readonly lines?: readonly string[];
  readonly pairs?: Readonly<Record<string, string>>;
  readonly error?: string;
}

function parseLines(text: string, pairs: boolean): ParsedLines {
  const lines: string[] = [];
  const record: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '') continue;
    if (!pairs) {
      lines.push(trimmed);
      continue;
    }
    const at = trimmed.indexOf('=');
    if (at <= 0) return { error: `Every line reads KEY=value, and "${trimmed}" does not.` };
    const key = trimmed.slice(0, at).trim();
    if (key === '') return { error: `Every line reads KEY=value, and "${trimmed}" does not.` };
    record[key] = trimmed.slice(at + 1).trim();
  }
  return pairs ? { pairs: record } : { lines };
}

function rowHelp(entry: ServerEntry): string {
  if (entry.transport === 'stdio') {
    return [entry.command, ...entry.args].join(' ');
  }
  return entry.url;
}

export function McpServersPanel() {
  const [servers, setServers] = useState<ServerEntry[] | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [dialog, setDialog] = useState<{ open: boolean; entry?: ServerEntry }>({ open: false });
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | undefined>(undefined);
  const [connections, setConnections] = useState<Record<string, ConnectionState>>({});

  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('extensions.settings.get', { extensionId: EXTENSION_ID })
      .then((response: GetSettingsResponse) => {
        if (!live) return;
        if (response.status === 'rejected') {
          setLoadError(response.reason ?? 'The extension refused to answer.');
          return;
        }
        setServers(serversFrom(response.values));
      })
      .catch((error: unknown) => {
        if (live) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      });
    return () => {
      live = false;
    };
  }, []);

  const save = (next: ServerEntry[]): void => {
    setSaveError(undefined);
    setConnections({});
    getIpcClient()
      .invoke('extensions.settings.save', {
        extensionId: EXTENSION_ID,
        values: { servers: next },
      })
      .then((response) => {
        if (response.status === 'rejected') {
          setSaveError(response.reason ?? 'The servers were rejected.');
          return;
        }
        setServers(next);
      })
      .catch((error: unknown) => {
        setSaveError(error instanceof Error ? error.message : String(error));
      });
  };

  const upsert = (entry: ServerEntry): void => {
    const at = servers?.findIndex((one) => one.id === entry.id) ?? -1;
    if (servers === undefined || at === -1) {
      save([...(servers ?? []), entry]);
      return;
    }
    save(servers.map((one, index) => (index === at ? entry : one)));
  };

  const setEnabled = (entry: ServerEntry, enabled: boolean): void => {
    save((servers ?? []).map((one) => (one.id === entry.id ? { ...one, enabled } : one)));
  };

  const remove = (entry: ServerEntry): void => {
    save((servers ?? []).filter((one) => one.id !== entry.id));
  };

  const checkConnections = (): void => {
    setChecking(true);
    setCheckError(undefined);
    getIpcClient()
      .invoke('capabilities.invoke', { capabilityId: 'mcp.listTools', input: {} })
      .then((response) => {
        if (response.status !== 'invoked') {
          setCheckError(response.error ?? response.reason ?? 'The servers could not be checked.');
          return;
        }
        setConnections(connectionStatesFrom(response.output));
      })
      .catch((error: unknown) => {
        setCheckError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => setChecking(false));
  };

  return (
    <div className="mcp-servers">
      {saveError === undefined ? null : (
        <p className="mcp-servers-error" role="alert">
          {saveError}
        </p>
      )}
      {checkError === undefined ? null : (
        <p className="mcp-servers-error" role="alert">
          {checkError}
        </p>
      )}
      <SettingsGroup>
        {loadError !== undefined ? (
          <ErrorState title="The servers could not be read" message={loadError} />
        ) : servers === undefined ? (
          <Spinner label="Loading servers" />
        ) : servers.length === 0 ? (
          <EmptyState
            title="No MCP servers"
            hint="Add a server to bring its tools into a conversation."
          />
        ) : (
          servers.map((entry) => {
            const connection = connections[entry.id];
            return (
              <SettingsRow
                key={entry.id}
                label={entry.name}
                help={rowHelp(entry)}
                control={
                  <span className="mcp-servers-row-controls">
                    {connection === undefined ? null : connection.state === 'connected' ? (
                      <StatusChip tone="success">
                        {connection.toolCount === 1 ? '1 tool' : `${connection.toolCount} tools`}
                      </StatusChip>
                    ) : (
                      <span title={connection.error}>
                        <StatusChip tone="danger">failed</StatusChip>
                      </span>
                    )}
                    <Tag>{entry.transport}</Tag>
                    <Tag tone={entry.class === 'gated' ? 'attention' : 'neutral'}>
                      {entry.class}
                    </Tag>
                    <Toggle
                      ariaLabel={`Enable ${entry.name}`}
                      checked={entry.enabled}
                      onChange={(checked) => setEnabled(entry, checked)}
                    />
                    <IconButton
                      icon="pencil"
                      label={`Edit ${entry.name}`}
                      onClick={() => setDialog({ open: true, entry })}
                    />
                    <IconButton
                      icon="close"
                      label={`Remove ${entry.name}`}
                      onClick={() => remove(entry)}
                    />
                  </span>
                }
              />
            );
          })
        )}
        <div className="mcp-servers-add">
          <Button variant="secondary" loading={checking} onClick={checkConnections}>
            Check connections
          </Button>
          <Button variant="secondary" onClick={() => setDialog({ open: true })}>
            Add server
          </Button>
        </div>
      </SettingsGroup>
      {dialog.open ? (
        <ServerDialog
          entry={dialog.entry}
          onCancel={() => setDialog({ open: false })}
          onSave={upsert}
        />
      ) : null}
    </div>
  );
}

function ServerDialog({
  entry,
  onCancel,
  onSave,
}: {
  entry: ServerEntry | undefined;
  onCancel: () => void;
  onSave: (entry: ServerEntry) => void;
}) {
  const [name, setName] = useState(entry?.name ?? '');
  const [transport, setTransport] = useState<'stdio' | 'http'>(entry?.transport ?? 'stdio');
  const [command, setCommand] = useState(entry?.transport === 'stdio' ? entry.command : '');
  const [argsText, setArgsText] = useState(
    entry?.transport === 'stdio' ? entry.args.join('\n') : '',
  );
  const [envText, setEnvText] = useState(
    entry?.transport === 'stdio' ? pairsToText(entry.env) : '',
  );
  const [url, setUrl] = useState(entry?.transport === 'http' ? entry.url : '');
  const [headersText, setHeadersText] = useState(
    entry?.transport === 'http' ? pairsToText(entry.headers) : '',
  );
  const [trustClass, setTrustClass] = useState<TrustClass>(entry?.class ?? 'gated');
  const [enabled, setEnabled] = useState(entry?.enabled ?? true);
  const [formError, setFormError] = useState<string | undefined>(undefined);

  const submit = (): void => {
    const trimmedName = name.trim();
    if (trimmedName === '') {
      setFormError('The server needs a name.');
      return;
    }
    const shared = {
      id: entry?.id ?? crypto.randomUUID(),
      name: trimmedName,
      enabled,
      class: trustClass,
    };
    if (transport === 'stdio') {
      const trimmedCommand = command.trim();
      if (trimmedCommand === '') {
        setFormError('A stdio server needs a command.');
        return;
      }
      const env = parseLines(envText, true);
      if (env.error !== undefined) {
        setFormError(env.error);
        return;
      }
      const args = parseLines(argsText, false);
      onSave({
        ...shared,
        transport: 'stdio',
        command: trimmedCommand,
        args: args.lines ?? [],
        env: env.pairs ?? {},
      });
      return;
    }
    const trimmedUrl = url.trim();
    try {
      new URL(trimmedUrl);
    } catch {
      setFormError('The URL is not valid.');
      return;
    }
    const headers = parseLines(headersText, true);
    if (headers.error !== undefined) {
      setFormError(headers.error);
      return;
    }
    onSave({ ...shared, transport: 'http', url: trimmedUrl, headers: headers.pairs ?? {} });
  };

  return (
    <Dialog
      open
      onClose={onCancel}
      title={entry === undefined ? 'Add a server' : `Edit ${entry.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <div className="mcp-server-dialog">
        {formError === undefined ? null : (
          <p className="mcp-servers-error" role="alert">
            {formError}
          </p>
        )}
        <Input label="Name" value={name} onChange={setName} required />
        <Select
          label="Transport"
          value={transport}
          onChange={(value) => setTransport(value === 'http' ? 'http' : 'stdio')}
          options={[
            { value: 'stdio', label: 'stdio — a local command' },
            { value: 'http', label: 'HTTP — a streamable URL' },
          ]}
        />
        {transport === 'stdio' ? (
          <>
            <Input
              label="Command"
              value={command}
              onChange={setCommand}
              placeholder="npx"
              required
            />
            <Textarea
              label="Arguments"
              description="One argument per line."
              value={argsText}
              onChange={setArgsText}
              rows={3}
            />
            <Textarea
              label="Environment"
              description="KEY=value, one pair per line. Stored as a setting, never listed."
              value={envText}
              onChange={setEnvText}
              rows={3}
            />
          </>
        ) : (
          <>
            <Input
              label="URL"
              type="url"
              value={url}
              onChange={setUrl}
              placeholder="http://127.0.0.1:8099/mcp"
              required
            />
            <Textarea
              label="Headers"
              description="KEY=value, one pair per line. Stored as a setting, never listed."
              value={headersText}
              onChange={setHeadersText}
              rows={3}
            />
          </>
        )}
        <Select
          label="Trust"
          value={trustClass}
          onChange={(value) => setTrustClass(value === 'free' ? 'free' : 'gated')}
          options={[
            { value: 'gated', label: 'gated — calls wait for the approval' },
            { value: 'free', label: 'free — calls run at once' },
          ]}
        />
        <Toggle label="Enabled" checked={enabled} onChange={setEnabled} />
      </div>
    </Dialog>
  );
}
