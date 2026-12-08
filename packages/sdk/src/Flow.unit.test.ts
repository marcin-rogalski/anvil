import { describe, expect, it } from 'vitest';
import { flowSchema, triggerSchema } from './Flow';
import type { Flow, Trigger } from './Flow';

const manualFlow = {
  id: 'demo.turn',
  name: 'Agent turn',
  trigger: { kind: 'manual' },
  nodes: [
    { id: 'context', capability: 'demo.build' },
    { id: 'chat', binding: '$input.modelRef' },
  ],
  edges: [{ from: { node: 'context' }, to: { node: 'chat', input: 'modelRef' } }],
} satisfies Flow;

describe('flowSchema', () => {
  it('parses a complete flow document', () => {
    expect(flowSchema.parse(manualFlow)).toEqual(manualFlow);
  });

  it('parses a flow with a description', () => {
    const described = { ...manualFlow, description: 'Answers one agent turn' };
    expect(flowSchema.parse(described)).toEqual(described);
  });

  it('rejects an empty description, which is written by leaving it out', () => {
    expect(flowSchema.safeParse({ ...manualFlow, description: '' }).success).toBe(false);
  });

  it('rejects a flow id without a namespace', () => {
    expect(flowSchema.safeParse({ ...manualFlow, id: 'turn' }).success).toBe(false);
  });

  it('rejects a node with no id', () => {
    const nodes = [{ capability: 'demo.build' }];
    expect(flowSchema.safeParse({ ...manualFlow, nodes }).success).toBe(false);
  });

  it('rejects an edge endpoint that is not a node id string', () => {
    const edges = [{ from: { node: 1 }, to: { node: 'chat', input: 'x' } }];
    expect(flowSchema.safeParse({ ...manualFlow, edges }).success).toBe(false);
  });
});

describe('triggerSchema', () => {
  it('parses every declared kind', () => {
    const triggers = [
      { kind: 'event', type: 'sensor.temp.threshold', filter: { sources: ['sensor'] } },
      { kind: 'http', method: 'POST', path: '/hooks/turn' },
      { kind: 'cron', cron: '*/5 * * * *' },
      { kind: 'once', once: '2026-12-06T09:00' },
      { kind: 'manual' },
    ] satisfies Trigger[];
    for (const trigger of triggers) {
      expect(triggerSchema.parse(trigger)).toEqual(trigger);
    }
  });

  it('rejects an unknown kind', () => {
    expect(triggerSchema.safeParse({ kind: 'websocket' }).success).toBe(false);
  });

  it('parses a cron or once trigger carrying a timezone', () => {
    const triggers = [
      { kind: 'cron', cron: '30 2 * * *', tz: 'Europe/Warsaw' },
      { kind: 'once', once: '2026-12-06T09:00', tz: 'Europe/Warsaw' },
    ] satisfies Trigger[];
    for (const trigger of triggers) {
      expect(triggerSchema.parse(trigger)).toEqual(trigger);
    }
  });

  it('rejects an empty timezone on a schedule trigger', () => {
    expect(triggerSchema.safeParse({ kind: 'cron', cron: '*/5 * * * *', tz: '' }).success).toBe(
      false,
    );
  });

  it('rejects an http path that does not start with a slash', () => {
    const trigger = { kind: 'http', method: 'GET', path: 'hooks/turn' };
    expect(triggerSchema.safeParse(trigger).success).toBe(false);
  });

  it('rejects an unknown http method', () => {
    const trigger = { kind: 'http', method: 'PURGE', path: '/hooks/turn' };
    expect(triggerSchema.safeParse(trigger).success).toBe(false);
  });

  it('parses an http trigger declaring query, headers and body fields', () => {
    const trigger = {
      kind: 'http',
      method: 'POST',
      path: '/hooks/turn',
      query: { since: 'number' },
      headers: { 'x-shared-secret': 'string' },
      body: { text: 'string' },
    } satisfies Trigger;
    expect(triggerSchema.parse(trigger)).toEqual(trigger);
  });

  it('rejects an http field declaration whose type is not a primitive', () => {
    const trigger = { kind: 'http', method: 'POST', path: '/hooks/turn', body: { data: 'object' } };
    expect(triggerSchema.safeParse(trigger).success).toBe(false);
  });

  it('rejects an http field declaration with an empty field name', () => {
    const trigger = { kind: 'http', method: 'POST', path: '/hooks/turn', body: { '': 'string' } };
    expect(triggerSchema.safeParse(trigger).success).toBe(false);
  });
});
