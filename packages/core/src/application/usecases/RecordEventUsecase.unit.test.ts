import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { Fact } from '../../domain/Fact';
import {
  LOG_PAYLOAD_REJECTED,
  LOG_SOURCE_REJECTED,
  LOG_TYPE_REJECTED,
  SYSTEM_PING,
} from '../../domain/FactType';
import { FactTypeRegistry } from '../../domain/FactTypeRegistry';
import { LOG_SOURCE, SourceRegistry } from '../../domain/SourceRegistry';
import type {
  EventLogPort,
  EventQuery,
  FactSearchHit,
  NewFact,
} from '../ports/adapters/EventLogPort';
import { RecordEventUsecase } from './RecordEventUsecase';

class FakeEventLog implements EventLogPort {
  readonly appended: Fact[] = [];

  async append(fact: NewFact): Promise<Fact> {
    const stored: Fact = {
      id: `id-${this.appended.length + 1}`,
      seq: this.appended.length + 1,
      time: fact.time,
      type: fact.type,
      source: fact.source,
      traceId: fact.traceId,
      spanId: fact.spanId,
      parentSpanId: fact.parentSpanId,
      priority: fact.priority,
      payload: fact.payload,
    };
    this.appended.push(stored);
    return stored;
  }

  async search(): Promise<FactSearchHit[]> {
    return [];
  }

  async query(_query: EventQuery): Promise<Fact[]> {
    return [...this.appended];
  }
}

const seededRegistries = (): { typeRegistry: FactTypeRegistry; sourceRegistry: SourceRegistry } => {
  const typeRegistry = new FactTypeRegistry();
  for (const descriptor of [
    SYSTEM_PING,
    LOG_TYPE_REJECTED,
    LOG_SOURCE_REJECTED,
    LOG_PAYLOAD_REJECTED,
  ]) {
    typeRegistry.register(descriptor);
  }
  const sourceRegistry = new SourceRegistry();
  sourceRegistry.register(LOG_SOURCE);
  sourceRegistry.register('system');
  return { typeRegistry, sourceRegistry };
};

const buildUsecase = (): {
  usecase: RecordEventUsecase;
  log: FakeEventLog;
} => {
  const log = new FakeEventLog();
  const { typeRegistry, sourceRegistry } = seededRegistries();
  return { usecase: new RecordEventUsecase({ eventLog: log, typeRegistry, sourceRegistry }), log };
};

describe('RecordEventUsecase', () => {
  it('records a registered type with the descriptor default priority', async () => {
    const { usecase, log } = buildUsecase();
    const result = await usecase.recordEvent({
      type: 'system.ping',
      source: 'system',
      traceId: 'trace-1',
      payload: { ok: true },
      time: '2026-12-06T00:00:00.000Z',
    });
    expect(result.status).toBe('recorded');
    if (result.status !== 'recorded') return;
    expect(result.fact.priority).toBe('low');
    expect(result.fact.time).toBe('2026-12-06T00:00:00.000Z');
    expect(log.appended).toHaveLength(1);
  });

  it('appends a type rejection fact for an unregistered type', async () => {
    const { usecase, log } = buildUsecase();
    const result = await usecase.recordEvent({
      type: 'chat.unknown',
      source: 'system',
      traceId: 'trace-1',
      payload: {},
    });
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') return;
    expect(result.reason).toBe('unknownType');
    expect(result.rejection.type).toBe('log.typeRejected');
    expect(result.rejection.source).toBe(LOG_SOURCE);
    expect(result.rejection.priority).toBe('critical');
    expect(result.rejection.payload).toMatchObject({
      reason: 'unknownType',
      attemptedType: 'chat.unknown',
    });
    expect(log.appended).toHaveLength(1);
  });

  it('appends a source rejection fact for an unregistered source', async () => {
    const { usecase } = buildUsecase();
    const result = await usecase.recordEvent({
      type: 'system.ping',
      source: 'stranger',
      traceId: 'trace-1',
      payload: {},
    });
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') return;
    expect(result.reason).toBe('unknownSource');
    expect(result.rejection.type).toBe(LOG_SOURCE_REJECTED.type);
  });

  it('appends a payload rejection fact when the declared schema fails', async () => {
    const { log } = buildUsecase();
    const typeRegistry = new FactTypeRegistry();
    for (const descriptor of [
      LOG_TYPE_REJECTED,
      LOG_SOURCE_REJECTED,
      LOG_PAYLOAD_REJECTED,
      {
        type: 'sensor.temp',
        description: 'temperature reading',
        defaultPriority: 'normal' as const,
        payloadSchema: z.object({ count: z.number() }),
      },
    ]) {
      typeRegistry.register(descriptor);
    }
    const sourceRegistry = new SourceRegistry();
    sourceRegistry.register('system');
    const strict = new RecordEventUsecase({ eventLog: log, typeRegistry, sourceRegistry });
    const result = await strict.recordEvent({
      type: 'sensor.temp',
      source: 'system',
      traceId: 'trace-1',
      payload: { count: 'hot' },
    });
    expect(result.status).toBe('rejected');
    if (result.status !== 'rejected') return;
    expect(result.reason).toBe('invalidPayload');
    expect(result.rejection.type).toBe(LOG_PAYLOAD_REJECTED.type);
  });
});
