import type { Fact } from './Fact';
import type { ProjectionDefinition } from './Projection';

export class UnprocessedStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnprocessedStateError';
  }
}

export interface UnprocessedEntry {
  readonly factId: string;
  readonly seq: number;
}

export interface UnprocessedState {
  readonly pending: readonly UnprocessedEntry[];
}

export class UnprocessedProjection implements ProjectionDefinition<UnprocessedState> {
  readonly name = 'unprocessed';
  readonly initial: UnprocessedState = { pending: [] };
  readonly #addresses: readonly string[];

  constructor(addresses: readonly string[]) {
    this.#addresses = addresses;
  }

  parse(raw: unknown): UnprocessedState {
    const record = this.#asRecord(raw);
    if (!record || !Array.isArray(record.pending)) {
      throw new UnprocessedStateError('stored state is not an unprocessed projection state');
    }
    const pending = record.pending.map((entry) => {
      const item = this.#asRecord(entry);
      if (
        !item ||
        typeof item.factId !== 'string' ||
        typeof item.seq !== 'number' ||
        !Number.isInteger(item.seq)
      ) {
        throw new UnprocessedStateError('pending entry is not { factId: string, seq: number }');
      }
      return { factId: item.factId, seq: item.seq };
    });
    return { pending };
  }

  fold(state: UnprocessedState, facts: readonly Fact[]): UnprocessedState {
    let pending = state.pending;
    for (const fact of facts) {
      if (this.#addresses.includes(fact.type)) {
        pending = [...pending, { factId: fact.id, seq: fact.seq }];
      }
      const handledId = this.#handledFactId(fact);
      if (handledId !== undefined) {
        pending = pending.filter((entry) => entry.factId !== handledId);
      }
    }
    return { pending };
  }

  #handledFactId(fact: Fact): string | undefined {
    const payload = this.#asRecord(fact.payload);
    const value = payload?.handledFactId;
    return typeof value === 'string' ? value : undefined;
  }

  #asRecord(value: unknown): Record<string, unknown> | undefined {
    return typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : undefined;
  }
}
