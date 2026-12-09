import type { CallContext, FactDto } from '@anvil/sdk';
import manifest from '../anvil.extension.json';
import { describe, expect, it } from 'vitest';
import extension from '../index.js';

const capabilityOf = (id: string) => {
  const found = extension.capabilities.find((entry) => entry.descriptor.id === id);
  if (found === undefined) {
    throw new Error(`the extension declares no capability "${id}"`);
  }
  return found;
};

const sensorRecord = capabilityOf('sensor.record');

const triggerFact = (body: unknown): FactDto => ({
  id: 'fact-trigger',
  seq: 1,
  time: '2026-12-07T00:00:00.000Z',
  type: 'trigger.matched',
  source: 'webhook',
  traceId: 'trace-webhook',
  priority: 'normal',
  payload: { method: 'POST', path: '/hooks/sensor-note', flowId: 'sensor.note', body },
});

const contextFor = (options: {
  triggerFact?: FactDto;
  emitted?: { type: string; payload: unknown }[];
  emitResult?:
    | { status: 'recorded'; factId: string; seq: number }
    | { status: 'rejected'; reason: string };
}): CallContext => ({
  traceId: 'trace-run',
  capabilityId: 'sensor.record',
  triggerFact: options.triggerFact,
  signal: new AbortController().signal,
  settings: undefined,
  openStream: async () => {
    throw new Error('openStream is never used by this capability');
  },
  attach: () => {
    throw new Error('attach is never used by this capability');
  },
  emit: async (input) => {
    options.emitted?.push({ type: input.type, payload: input.payload });
    return options.emitResult ?? { status: 'recorded', factId: 'fact-emitted', seq: 2 };
  },
  broadcast: () => {},
  feedViews: () => {},
  listFacts: async () => [],
  provide: () => {},
  use: async () => {
    throw new Error('use is never used by this capability');
  },
  set: () => {},
  get: () => undefined,
  logger: { info: () => {}, warn: () => {}, error: () => {} },
});

describe('sensor.record', () => {
  it('records the note in the thread the sender named', async () => {
    const emitted: { type: string; payload: unknown }[] = [];
    const output = await sensorRecord.run(
      {},
      contextFor({ triggerFact: triggerFact({ note: 'sensor fired', threadId: 'chat' }), emitted }),
    );

    expect(output).toEqual({ recorded: true });
    expect(emitted).toEqual([
      { type: 'sensor.note', payload: { note: 'sensor fired', threadId: 'chat' } },
    ]);
  });

  it('fails without a webhook body', async () => {
    await expect(sensorRecord.run({}, contextFor({}))).rejects.toThrow('webhook trigger');
  });

  it('fails when the note fact is refused', async () => {
    await expect(
      sensorRecord.run(
        {},
        contextFor({
          triggerFact: triggerFact({ note: 'sensor fired', threadId: 'chat' }),
          emitResult: { status: 'rejected', reason: 'unknownType' },
        }),
      ),
    ).rejects.toThrow('sensor.note was not recorded');
  });
});

describe('the sensor.note flow', () => {
  it('routes the posted body into the recording node over one http route', () => {
    const [flow] = manifest.contributions.flows;

    expect(flow.id).toBe('sensor.note');
    expect(flow.trigger).toMatchObject({ kind: 'http', method: 'POST' });
    expect(flow.nodes).toEqual([{ id: 'record', capability: 'sensor.record' }]);
    expect(flow.edges).toEqual([]);
  });
});
