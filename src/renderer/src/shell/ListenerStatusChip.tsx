import { StatusChip } from '@anvil/ui';
import { isListeningOnRequestedPort, useSystemStatus } from './systemStatus';

export function ListenerStatusChip() {
  const status = useSystemStatus();
  if (status === undefined) return null;
  if (status.state === 'stopped') {
    return (
      <StatusChip tone="danger" icon="alert">
        Listener stopped: port {status.requestedPort} is in use
      </StatusChip>
    );
  }
  if (!isListeningOnRequestedPort(status)) {
    return (
      <StatusChip tone="attention">
        Port {status.requestedPort} is in use; listening on {status.port}
      </StatusChip>
    );
  }
  return (
    <>
      <StatusChip tone="success">
        Listening on <span className="shell-footer-port">:{status.port}</span>
      </StatusChip>
      <StatusChip tone="success">MCP ready</StatusChip>
    </>
  );
}
