import type { DrivingPortName } from '../../DrivingPorts';

/**
 * The driving ports the v1 MCP tool surface deliberately omits, each with its reason.
 * The parity gate fails a port missing from both this file and the catalog; the list is
 * reviewed per entry, never a dump.
 */
export const MCP_PARITY_ALLOWLIST: Readonly<Partial<Record<DrivingPortName, string>>> = {
  activateRevision:
    'activation is the human decision: the Approvals view renders the proposal diff, and flows.save plus a refused flows.run prove a proposal cannot fire before it',
  revertToRevision:
    'rollback rewrites the head — a human repair surface owned by the flow designer, never an agent editing history',
  deactivateFlow:
    'stopping a live run is flows.cancel; retiring a flow entirely stays with the human settings surface',
  approveExtension:
    'approving an external extension is the human trust decision of epic 10; first-party extensions self-approve at startup',
  deactivateExtension:
    'disabling an extension is the human trust surface; an agent never switches itself or its peers off',
  revalidateExtension:
    'the filesystem watcher drives revalidation (ExtensionChangeConsumer); an agent re-scan would race it',
  revokeExtension:
    'humanAlways and destructive: v1 keeps revocation at the settings UI and the approval proposal path, never a direct agent tool',
  setExtensionEnabled:
    'switching an extension off is the human use surface; an agent never switches itself or its peers off, and the approval it keeps is the gate the tools answer to',
  requestApproval:
    'the gate itself is not a tool: agents propose through the gated tools (flows.save, extensions.saveSettings), whose subjects and snapshots the usecases build',
};
