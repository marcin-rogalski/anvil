import type { BlackboardFactory } from '@anvil/sdk';

export class Blackboard {
  readonly #providers = new Map<string, BlackboardFactory>();
  readonly #resolving = new Map<string, Promise<unknown>>();
  readonly #state = new Map<string, unknown>();

  provide(key: string, factory: BlackboardFactory): void {
    if (this.#providers.has(key)) {
      throw new Error(`blackboard key "${key}" is already provided`);
    }
    this.#providers.set(key, factory);
  }

  use(key: string): Promise<unknown> {
    const pending = this.#resolving.get(key);
    if (pending) {
      return pending;
    }
    const factory = this.#providers.get(key);
    if (!factory) {
      return Promise.reject(new Error(`blackboard key "${key}" has no provider`));
    }
    // The promise, not the value, is the cache unit: two consumers racing on a cold key
    // share one factory call. A failed resolution is dropped so a later consumer retries.
    const resolving = Promise.resolve().then(() => factory());
    this.#resolving.set(key, resolving);
    resolving.catch(() => {
      this.#resolving.delete(key);
    });
    return resolving;
  }

  set(key: string, value: unknown): void {
    this.#state.set(key, value);
  }

  get(key: string): unknown {
    return this.#state.get(key);
  }
}
