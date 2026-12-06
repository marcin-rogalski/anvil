import { matchesFactTypePattern } from '../../domain/BusFilter';
import type { Fact } from '../../domain/Fact';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';

export interface TriggerMatch {
  readonly flowId: string;
  readonly revisionId: string;
}

export class TriggerMatcher {
  readonly #store: FlowStorePort;

  constructor(deps: { store: FlowStorePort }) {
    this.#store = deps.store;
  }

  // Every active flow whose event trigger accepts this fact. More than one match is normal:
  // fan-out is expressed by emission, so the consumer starts a run per match (ADR-0006).
  async matchFact(fact: Fact): Promise<TriggerMatch[]> {
    const heads = await this.#store.listHeads({ status: 'active' });
    const matches: TriggerMatch[] = [];
    for (const head of heads) {
      const revision = await this.#store.getRevision(head.revisionId);
      if (!revision) {
        continue;
      }
      const trigger = revision.content.trigger;
      if (trigger.kind !== 'event') {
        continue;
      }
      if (!matchesFactTypePattern(trigger.type, fact.type)) {
        continue;
      }
      if (!this.#payloadMatches(fact.payload, trigger.filter)) {
        continue;
      }
      matches.push({ flowId: head.flowId, revisionId: head.revisionId });
    }
    return matches;
  }

  // The filter is a partial expectation: every entry must match, objects key by key,
  // arrays require each filtered element to be present in the payload.
  #payloadMatches(payload: unknown, filter: Record<string, unknown> | undefined): boolean {
    if (filter === undefined) {
      return true;
    }
    if (typeof payload !== 'object' || payload === null) {
      return false;
    }
    const record = payload as Record<string, unknown>;
    return Object.entries(filter).every(([key, expected]) =>
      this.#valueMatches(record[key], expected),
    );
  }

  #valueMatches(actual: unknown, expected: unknown): boolean {
    if (Array.isArray(expected)) {
      return (
        Array.isArray(actual) &&
        expected.every((element) =>
          actual.some((candidate) => this.#valueMatches(candidate, element)),
        )
      );
    }
    if (typeof expected === 'object' && expected !== null) {
      if (typeof actual !== 'object' || actual === null) {
        return false;
      }
      const record = actual as Record<string, unknown>;
      return Object.entries(expected).every(([key, nested]) =>
        this.#valueMatches(record[key], nested),
      );
    }
    return actual === expected;
  }
}
