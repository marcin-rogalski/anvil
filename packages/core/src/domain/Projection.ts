import type { Fact } from './Fact';

/** One projection concept: restores remembered state and folds new facts into it. */
export interface ProjectionDefinition<TState> {
  readonly name: string;
  readonly initial: TState;
  parse(raw: unknown): TState;
  fold(state: TState, facts: readonly Fact[]): TState;
}
