export const APPROVAL_SOURCE = 'approval';
export const BUS_SOURCE = 'bus';
export const CAPABILITY_SOURCE = 'capability';
export const EXTENSION_SOURCE = 'extension';
export const FLOW_SOURCE = 'flow';
export const LOG_SOURCE = 'log';
export const MCP_SOURCE = 'mcp';
export const SCHEDULER_SOURCE = 'scheduler';
export const STREAM_SOURCE = 'stream';
export const SYSTEM_SOURCE = 'system';
export const VIEW_SOURCE = 'view';
export const WEBHOOK_SOURCE = 'webhook';

export class SourceRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceRegistrationError';
  }
}

export class SourceRegistry {
  readonly #sources = new Set<string>();

  register(source: string): void {
    if (this.#sources.has(source)) {
      throw new SourceRegistrationError(`source "${source}" is already registered`);
    }
    this.#sources.add(source);
  }

  has(source: string): boolean {
    return this.#sources.has(source);
  }
}
