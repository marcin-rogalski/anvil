import type { ToolContribution } from '@anvil/sdk';

/**
 * The registry of contributed tools: where a name resolves to a tool. Registering a
 * name replaces what it held; unregistering an unknown name is silent; get returns
 * undefined for an unknown name.
 */
export interface ToolRegistryPort {
  register(tool: ToolContribution): void;
  unregister(name: string): void;
  unregisterForExtension(extensionId: string): void;
  get(name: string): ToolContribution | undefined;
  list(): ToolContribution[];
}
