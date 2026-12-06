import { defineExtension } from '@anvil/sdk';

// No capabilities: the extension's contribution is its view, which reads the approval
// queue over IPC. The manifest and this module must declare the same capability set — empty.
export default defineExtension({
  id: 'anvil.approvals',
  version: '1.0.0',
  api: '^1',
  capabilities: [],
});
