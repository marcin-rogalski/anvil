import { describe, expect, it } from 'vitest';
import type { Fact } from './Fact';
import { UnprocessedProjection, UnprocessedStateError } from './UnprocessedProjection';

const fact = (overrides: Partial<Fact> & Pick<Fact, 'id' | 'seq' | 'type' | 'payload'>): Fact => ({
  time: '2026-12-06T00:00:00.000Z',
  source: 'system',
  traceId: 'trace-1',
  ...overrides,
});

describe('UnprocessedProjection', () => {
  const projection = new UnprocessedProjection(['system.ping']);

  it('collects facts of addressed types into pending', () => {
    const state = projection.fold(projection.initial, [
      fact({ id: 'a', seq: 1, type: 'system.ping', payload: {} }),
      fact({ id: 'b', seq: 2, type: 'chat.prompt', payload: {} }),
    ]);
    expect(state.pending).toEqual([{ factId: 'a', seq: 1 }]);
  });

  it('removes the entry a handling fact references', () => {
    const addressed = fact({ id: 'a', seq: 1, type: 'system.ping', payload: {} });
    const handling = fact({
      id: 'h',
      seq: 2,
      type: 'system.handled',
      payload: { handledFactId: 'a' },
    });
    const state = projection.fold(projection.fold(projection.initial, [addressed]), [handling]);
    expect(state.pending).toEqual([]);
  });

  it('ignores handling facts that reference nothing pending', () => {
    const orphan = fact({
      id: 'h',
      seq: 1,
      type: 'system.handled',
      payload: { handledFactId: 'x' },
    });
    const state = projection.fold(projection.initial, [orphan]);
    expect(state.pending).toEqual([]);
  });

  it('ignores non-string handled references', () => {
    const addressed = fact({ id: 'a', seq: 1, type: 'system.ping', payload: {} });
    const broken = fact({ id: 'h', seq: 2, type: 'system.handled', payload: { handledFactId: 7 } });
    const state = projection.fold(projection.fold(projection.initial, [addressed]), [broken]);
    expect(state.pending).toEqual([{ factId: 'a', seq: 1 }]);
  });

  it('parses a well-formed stored state', () => {
    const state = projection.parse({ pending: [{ factId: 'a', seq: 1 }] });
    expect(state).toEqual({ pending: [{ factId: 'a', seq: 1 }] });
  });

  it('refuses stored state that is not its shape', () => {
    expect(() => projection.parse({ pending: 'no' })).toThrow(UnprocessedStateError);
    expect(() => projection.parse({ pending: [{ factId: 'a' }] })).toThrow(UnprocessedStateError);
    expect(() => projection.parse(null)).toThrow(UnprocessedStateError);
  });
});
