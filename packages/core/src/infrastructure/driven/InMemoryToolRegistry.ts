import type { ToolContribution } from '@anvil/sdk';
import type { ToolRegistryPort } from '../../application/ports/adapters/ToolRegistryPort';

export class InMemoryToolRegistry implements ToolRegistryPort {
  readonly #tools = new Map<string, ToolContribution>();

  register(tool: ToolContribution): void {
    this.#tools.set(tool.name, tool);
  }

  unregister(name: string): void {
    this.#tools.delete(name);
  }

  unregisterForExtension(extensionId: string): void {
    for (const [name, tool] of this.#tools) {
      if (tool.extensionId === extensionId) {
        this.#tools.delete(name);
      }
    }
  }

  get(name: string): ToolContribution | undefined {
    return this.#tools.get(name);
  }

  list(): ToolContribution[] {
    return [...this.#tools.values()];
  }
}
