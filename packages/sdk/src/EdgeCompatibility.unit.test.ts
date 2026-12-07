import { z } from 'zod';
import type { ZodType } from 'zod';
import { describe, expect, it } from 'vitest';
import { findEdgeTypeProblem, type JsonSchemaFragment } from './EdgeCompatibility';

// The comparison reads exactly what the wire carries: the conversion the channels and the
// engine both use, never a hand-written schema.
function schemaOf(schema: ZodType): JsonSchemaFragment {
  return z.toJSONSchema(schema) as JsonSchemaFragment;
}

function edge(
  produced: JsonSchemaFragment | undefined,
  producedField: string | undefined,
  consumed: JsonSchemaFragment | undefined,
  consumedField: string,
): string | undefined {
  return findEdgeTypeProblem({
    produced,
    producedField,
    consumed,
    consumedField,
    fromLabel: 'producer',
    toLabel: 'consumer',
  });
}

const STRING = schemaOf(z.string());
const NUMBER = schemaOf(z.number());
const INTEGER = schemaOf(z.number().int());
const BOOLEAN = schemaOf(z.boolean());
const ANY = schemaOf(z.unknown());
const RECORD = schemaOf(z.record(z.string(), z.unknown()));

// A consumer field is always declared inside an object schema: the gate validates the
// incoming record, so a bare scalar input can never receive an edge at all.
const wants = (field: JsonSchemaFragment): JsonSchemaFragment => ({
  type: 'object',
  properties: { field },
  required: ['field'],
});

describe('findEdgeTypeProblem', () => {
  it('passes the shapes that carry: same type, widening, unknowns, open shapes', () => {
    expect(edge(STRING, undefined, wants(STRING), 'field')).toBeUndefined();
    expect(edge(INTEGER, undefined, wants(NUMBER), 'field')).toBeUndefined();
    expect(edge(ANY, undefined, wants(STRING), 'field')).toBeUndefined();
    expect(edge(STRING, undefined, wants(ANY), 'field')).toBeUndefined();
    expect(edge(RECORD, 'anything', wants(STRING), 'field')).toBeUndefined();
    expect(edge(RECORD, undefined, wants(RECORD), 'field')).toBeUndefined();
    expect(edge(schemaOf(z.enum(['a', 'b'])), undefined, wants(STRING), 'field')).toBeUndefined();
    expect(
      edge(schemaOf(z.array(z.string())), undefined, wants(schemaOf(z.array(z.string()))), 'field'),
    ).toBeUndefined();
    expect(
      edge(
        schemaOf(z.union([z.string(), z.number()])),
        undefined,
        wants(schemaOf(z.union([z.string(), z.number(), z.boolean()]))),
        'field',
      ),
    ).toBeUndefined();
  });

  it('passes a partial object: the producer may carry more than the consumer requires', () => {
    const produced = schemaOf(z.object({ text: z.string(), extra: z.number() }));
    const consumed = wants(schemaOf(z.object({ text: z.string() })));
    expect(edge(produced, undefined, consumed, 'field')).toBeUndefined();
  });

  it('refuses the shapes that clash, naming both ends', () => {
    expect(edge(STRING, undefined, wants(NUMBER), 'field')).toContain('delivers string');
    expect(edge(NUMBER, undefined, wants(STRING), 'field')).toContain('delivers number');
    expect(edge(BOOLEAN, undefined, wants(STRING), 'field')).toContain('delivers boolean');
    expect(edge(STRING, undefined, wants(schemaOf(z.array(z.string()))), 'field')).toContain(
      'delivers string',
    );
  });

  it('refuses a union whose members do not all fit', () => {
    const produced = schemaOf(z.union([z.string(), z.number()]));
    expect(edge(produced, undefined, wants(STRING), 'field')).toContain('delivers string | number');
  });

  it('refuses a selected field the producer does not have', () => {
    const produced = schemaOf(z.object({ text: z.string() }));
    expect(edge(produced, 'missing', wants(STRING), 'field')).toContain('produces no field');
    expect(edge(STRING, 'field', wants(STRING), 'field')).toContain('produces no field');
  });

  it('refuses a field the consumer does not declare, and a scalar consumer outright', () => {
    const consumed = schemaOf(z.object({ text: z.string() }));
    expect(edge(STRING, undefined, consumed, 'other')).toContain('declares no input "other"');
    expect(edge(STRING, undefined, STRING, 'text')).toContain('takes no named inputs');
  });

  it('refuses an object missing a required field, at any depth', () => {
    const produced = schemaOf(z.object({ text: z.string() }));
    const consumed = wants(schemaOf(z.object({ text: z.string(), count: z.number() })));
    expect(edge(produced, undefined, consumed, 'field')).toContain(
      'does not carry required field "count"',
    );

    const shallow = schemaOf(z.object({ meta: z.object({ name: z.string() }) }));
    const deep = wants(
      schemaOf(z.object({ meta: z.object({ name: z.string(), age: z.number() }) })),
    );
    expect(edge(shallow, undefined, deep, 'field')).toContain(
      'does not carry required field "age"',
    );
  });

  it('compares a selected field against the declared field, not the whole object', () => {
    const produced = schemaOf(z.object({ text: z.string(), count: z.number() }));
    const consumed = schemaOf(z.object({ count: z.number() }));
    expect(edge(produced, 'count', consumed, 'count')).toBeUndefined();
    expect(edge(produced, 'text', consumed, 'count')).toContain('delivers string');
  });

  it('passes when either side is a binding: runtime resolution proves nothing here', () => {
    expect(edge(undefined, 'field', STRING, 'text')).toBeUndefined();
    expect(edge(STRING, undefined, undefined, 'text')).toBeUndefined();
  });
});
