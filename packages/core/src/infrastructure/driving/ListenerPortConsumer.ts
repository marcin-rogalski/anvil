import { z } from 'zod';
import type { EventBus } from '../../application/services/EventBus';
import type { BusMessage } from '../../domain/BusMessage';
import { APP_PREFERENCES_CHANGED } from '../../domain/FactType';
import type { WebhookEndpoint } from './WebhookEndpoint';

/** Where the app's one HTTP listener stands: `port` is the bound one, `requestedPort` the
 * one asked for, and they differ while the asked-for port is busy. */
export interface ListenerStatus {
  readonly state: 'listening' | 'stopped';
  readonly port: number | null;
  readonly requestedPort: number;
  readonly isPortOverridden: boolean;
}

type ListenerControl = Pick<WebhookEndpoint, 'start' | 'stop' | 'moveTo' | 'boundPort'>;

// The port-side trigger: the listener port preference is applied the moment its fact is
// recorded, without a restart (ADR-0014). A port that cannot be bound never fails the app;
// the status says so and the listener keeps whatever it already had.
export class ListenerPortConsumer {
  private static readonly changedSchema = z.object({
    changes: z.object({ listenerPort: z.number().int().optional() }),
  });

  readonly #webhook: ListenerControl;
  readonly #bus: EventBus;
  readonly #onStatusChange: (status: ListenerStatus) => void;
  #status: ListenerStatus;
  #unsubscribe: (() => void) | undefined;
  #moving: Promise<void> = Promise.resolve();

  constructor(deps: {
    webhook: ListenerControl;
    bus: EventBus;
    requestedPort: number;
    isPortOverridden: boolean;
    onStatusChange: (status: ListenerStatus) => void;
  }) {
    this.#webhook = deps.webhook;
    this.#bus = deps.bus;
    this.#onStatusChange = deps.onStatusChange;
    this.#status = {
      state: 'stopped',
      port: null,
      requestedPort: deps.requestedPort,
      isPortOverridden: deps.isPortOverridden,
    };
  }

  getStatus(): ListenerStatus {
    return this.#status;
  }

  async start(): Promise<void> {
    try {
      await this.#webhook.start();
      this.#update({ state: 'listening', port: this.#webhook.boundPort });
    } catch (error) {
      console.error(`listener: port ${this.#status.requestedPort} not bound:`, error);
    }
    this.#unsubscribe = this.#bus.subscribe({ types: [APP_PREFERENCES_CHANGED.type] }, (message) =>
      this.#follow(message),
    );
  }

  async stop(): Promise<void> {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    await this.#moving;
    await this.#webhook.stop();
  }

  #follow(message: BusMessage): Promise<void> | void {
    if (!('fact' in message) || this.#status.isPortOverridden) {
      return;
    }
    const parsed = ListenerPortConsumer.changedSchema.safeParse(message.fact.payload);
    const port = parsed.success ? parsed.data.changes.listenerPort : undefined;
    if (port === undefined) {
      return;
    }
    this.#moving = this.#moving.then(() => this.#moveTo(port));
    return this.#moving;
  }

  async #moveTo(port: number): Promise<void> {
    this.#update({ requestedPort: port });
    try {
      await this.#webhook.moveTo(port);
      this.#update({ state: 'listening', port: this.#webhook.boundPort });
    } catch (error) {
      console.error(`listener: port ${port} not bound:`, error);
    }
  }

  #update(change: Partial<ListenerStatus>): void {
    const next = { ...this.#status, ...change };
    const isChanged =
      next.state !== this.#status.state ||
      next.port !== this.#status.port ||
      next.requestedPort !== this.#status.requestedPort;
    this.#status = next;
    if (isChanged) {
      this.#onStatusChange(next);
    }
  }
}
