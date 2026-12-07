import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../application/services/EventBus';
import type {
  RecordEventInput,
  RecordEventPort,
  RecordEventResult,
} from '../../application/ports/usecases/RecordEventPort';
import { APP_PREFERENCES_CHANGED } from '../../domain/FactType';
import { ListenerPortConsumer, type ListenerStatus } from './ListenerPortConsumer';

class FakeRecordEvent implements RecordEventPort {
  async recordEvent(input: RecordEventInput): Promise<RecordEventResult> {
    return {
      status: 'recorded',
      fact: {
        id: crypto.randomUUID(),
        seq: 1,
        time: '2026-12-07T12:00:00.000Z',
        type: input.type,
        source: input.source,
        traceId: input.traceId,
        payload: input.payload,
      },
    };
  }
}

class FakeWebhook {
  boundPort = 0;
  readonly busyPorts = new Set<number>();
  readonly calls: string[] = [];
  moveGate: Promise<void> | undefined;

  async start(): Promise<void> {
    this.calls.push('start');
    this.#bind(this.requestedAtStart);
  }

  async moveTo(port: number): Promise<void> {
    this.calls.push(`moveTo ${port}`);
    await this.moveGate;
    this.#bind(port);
  }

  async stop(): Promise<void> {
    this.calls.push('stop');
  }

  requestedAtStart = 0;

  #bind(port: number): void {
    if (this.busyPorts.has(port)) throw new Error(`EADDRINUSE ${port}`);
    this.boundPort = port;
  }
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('ListenerPortConsumer', () => {
  let bus: EventBus;
  let webhook: FakeWebhook;
  let changes: ListenerStatus[];
  let logged: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    bus = new EventBus(new FakeRecordEvent());
    webhook = new FakeWebhook();
    changes = [];
    logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    logged.mockRestore();
  });

  function createConsumer(
    options: { requestedPort?: number; isPortOverridden?: boolean } = {},
  ): ListenerPortConsumer {
    const requestedPort = options.requestedPort ?? 40000;
    webhook.requestedAtStart = requestedPort;
    return new ListenerPortConsumer({
      webhook,
      bus,
      requestedPort,
      isPortOverridden: options.isPortOverridden ?? false,
      onStatusChange: (status) => changes.push(status),
    });
  }

  async function savePreferences(changed: Record<string, unknown>): Promise<void> {
    await bus.emit({
      type: APP_PREFERENCES_CHANGED.type,
      source: 'view',
      traceId: 'trace-1',
      payload: { changes: changed },
    });
    await settle();
  }

  it('reports stopped with no bound port before it starts', () => {
    expect(createConsumer().getStatus()).toEqual({
      state: 'stopped',
      port: null,
      requestedPort: 40000,
      isPortOverridden: false,
    });
  });

  it('listens on the requested port once started, and says so', async () => {
    const consumer = createConsumer();
    await consumer.start();
    expect(consumer.getStatus()).toEqual({
      state: 'listening',
      port: 40000,
      requestedPort: 40000,
      isPortOverridden: false,
    });
    expect(changes).toEqual([consumer.getStatus()]);
  });

  it('stays stopped, without throwing, when the requested port is busy at start', async () => {
    webhook.busyPorts.add(40000);
    const consumer = createConsumer();
    await consumer.start();
    expect(consumer.getStatus()).toEqual({
      state: 'stopped',
      port: null,
      requestedPort: 40000,
      isPortOverridden: false,
    });
    expect(changes).toEqual([]);
    expect(logged).toHaveBeenCalled();
  });

  it('moves the listener when the port preference changes', async () => {
    const consumer = createConsumer();
    await consumer.start();
    await savePreferences({ listenerPort: 40001 });
    expect(webhook.calls).toEqual(['start', 'moveTo 40001']);
    expect(consumer.getStatus()).toMatchObject({
      state: 'listening',
      port: 40001,
      requestedPort: 40001,
    });
    expect(changes.at(-1)).toEqual(consumer.getStatus());
  });

  it('keeps the old port and records the asked-for one when the new port is busy', async () => {
    const consumer = createConsumer();
    await consumer.start();
    webhook.busyPorts.add(40001);
    await savePreferences({ listenerPort: 40001 });
    expect(consumer.getStatus()).toMatchObject({
      state: 'listening',
      port: 40000,
      requestedPort: 40001,
    });
    expect(changes.at(-1)).toEqual(consumer.getStatus());
    expect(logged).toHaveBeenCalled();
  });

  it('starts listening when a stopped listener is given a free port', async () => {
    webhook.busyPorts.add(40000);
    const consumer = createConsumer();
    await consumer.start();
    await savePreferences({ listenerPort: 40002 });
    expect(consumer.getStatus()).toMatchObject({
      state: 'listening',
      port: 40002,
      requestedPort: 40002,
    });
  });

  it('stays stopped with the new requested port when that one is busy too', async () => {
    webhook.busyPorts.add(40000);
    webhook.busyPorts.add(40003);
    const consumer = createConsumer();
    await consumer.start();
    await savePreferences({ listenerPort: 40003 });
    expect(consumer.getStatus()).toMatchObject({
      state: 'stopped',
      port: null,
      requestedPort: 40003,
    });
  });

  it('ignores a port change while the environment overrides the port', async () => {
    const consumer = createConsumer({ isPortOverridden: true });
    await consumer.start();
    await savePreferences({ listenerPort: 40001 });
    expect(webhook.calls).toEqual(['start']);
    expect(consumer.getStatus()).toMatchObject({
      state: 'listening',
      port: 40000,
      requestedPort: 40000,
      isPortOverridden: true,
    });
  });

  it('ignores a preferences change that does not carry the port', async () => {
    const consumer = createConsumer();
    await consumer.start();
    await savePreferences({ theme: 'light' });
    expect(webhook.calls).toEqual(['start']);
    expect(changes).toHaveLength(1);
  });

  it('applies two quick port changes in the order they were saved', async () => {
    const consumer = createConsumer();
    await consumer.start();
    let release: () => void = () => {};
    webhook.moveGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await bus.emit({
      type: APP_PREFERENCES_CHANGED.type,
      source: 'view',
      traceId: 't1',
      payload: { changes: { listenerPort: 40001 } },
    });
    await bus.emit({
      type: APP_PREFERENCES_CHANGED.type,
      source: 'view',
      traceId: 't2',
      payload: { changes: { listenerPort: 40002 } },
    });
    await settle();
    expect(webhook.calls).toEqual(['start', 'moveTo 40001']);
    release();
    await settle();
    expect(webhook.calls).toEqual(['start', 'moveTo 40001', 'moveTo 40002']);
    expect(consumer.getStatus()).toMatchObject({ port: 40002, requestedPort: 40002 });
  });

  it('stops the endpoint and follows no more changes after stop', async () => {
    const consumer = createConsumer();
    await consumer.start();
    await consumer.stop();
    await savePreferences({ listenerPort: 40001 });
    expect(webhook.calls).toEqual(['start', 'stop']);
  });
});
