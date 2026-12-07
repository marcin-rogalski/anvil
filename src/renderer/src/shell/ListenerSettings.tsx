import { useEffect, useState } from 'react';
import { IconButton, Input, SettingsGroup, SettingsRow } from '@anvil/ui';
import { useAppPreferences, useSaveAppPreferences } from './appPreferences';
import { isListeningOnRequestedPort, useSystemStatus } from './systemStatus';

const MIN_PORT = 1;
const MAX_PORT = 65535;
const COPIED_SHOWN_MS = 2000;

const NOT_LISTENING_TEXT = 'Not listening';
const INVALID_PORT_TEXT = 'A port is a whole number from 1 to 65535.';

function findPortFromText(text: string): number | undefined {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const port = Number(trimmed);
  return port >= MIN_PORT && port <= MAX_PORT ? port : undefined;
}

export function ListenerSettings() {
  const preferences = useAppPreferences();
  const status = useSystemStatus();
  const { saveAppPreferences, saveError } = useSaveAppPreferences();
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const [portError, setPortError] = useState<string | undefined>(undefined);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const isOverridden = status?.isPortOverridden ?? false;
  const storedPort = isOverridden ? status?.requestedPort : preferences?.listenerPort;
  const shownPort = draft ?? (storedPort === undefined ? '' : String(storedPort));
  const mcpAddress = status?.mcpAddress ?? null;

  useEffect(() => {
    if (copyState !== 'copied') return;
    const timer = setTimeout(() => setCopyState('idle'), COPIED_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [copyState]);

  const commitPort = (): void => {
    if (draft === undefined) return;
    const port = findPortFromText(draft);
    if (port === undefined) {
      setPortError(INVALID_PORT_TEXT);
      return;
    }
    setDraft(undefined);
    // The stored port is retried when the listener is not on it, e.g. after the port was freed.
    const isUnbound = status !== undefined && status.port !== port;
    if (port !== storedPort || isUnbound) {
      saveAppPreferences({ listenerPort: port }, 'The port was not saved.');
    }
  };

  const copyAddress = (): void => {
    if (mcpAddress === null) return;
    navigator.clipboard.writeText(mcpAddress).then(
      () => setCopyState('copied'),
      () => setCopyState('failed'),
    );
  };

  return (
    <SettingsGroup>
      <SettingsRow
        label="Port"
        help={
          isOverridden
            ? 'ANVIL_WEBHOOK_PORT sets the port while it is set.'
            : 'Changing it restarts the listener. Webhook senders need the new address.'
        }
        control={
          <Input
            ariaLabel="Port"
            inputMode="numeric"
            value={shownPort}
            error={portError}
            disabled={isOverridden}
            onChange={(value) => {
              setDraft(value);
              setPortError(undefined);
            }}
            onCommit={commitPort}
          />
        }
      />
      <SettingsRow
        label="MCP address"
        help="Give this to an MCP client such as Claude Code."
        control={
          <>
            <Input
              ariaLabel="MCP address"
              readOnly
              value={mcpAddress ?? NOT_LISTENING_TEXT}
              onChange={() => {}}
            />
            <IconButton
              icon="copy"
              label="Copy the MCP address"
              disabled={mcpAddress === null}
              onClick={copyAddress}
            />
            {copyState === 'copied' ? <span role="status">Copied</span> : null}
          </>
        }
      />
      {status === undefined || status.state === 'listening' ? null : (
        <p className="shell-settings-error" role="alert">
          Port {status.requestedPort} is in use. The listener is stopped.
        </p>
      )}
      {status === undefined ||
      status.state === 'stopped' ||
      isListeningOnRequestedPort(status) ? null : (
        <p className="shell-settings-error" role="alert">
          Port {status.requestedPort} is in use. The listener stays on {status.port}.
        </p>
      )}
      {copyState === 'failed' ? (
        <p className="shell-settings-error" role="alert">
          The address was not copied.
        </p>
      ) : null}
      {saveError === undefined ? null : (
        <p className="shell-settings-error" role="alert">
          {saveError}
        </p>
      )}
    </SettingsGroup>
  );
}
