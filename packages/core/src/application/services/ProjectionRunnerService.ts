import type { ProjectionDefinition } from '../../domain/Projection';
import type { EventLogPort } from '../ports/adapters/EventLogPort';
import type { ProjectionCheckpointStorePort } from '../ports/adapters/ProjectionCheckpointStorePort';

interface ProjectionRunnerDeps {
  readonly eventLog: EventLogPort;
  readonly checkpoints: ProjectionCheckpointStorePort;
}

export interface ProjectionRun {
  readonly processed: number;
  readonly lastSeq: number;
}

export class ProjectionRunnerService {
  // The log port clamps pages at 1000; asking for more would just be clamped.
  private static readonly pageSize = 1000;

  readonly #eventLog: EventLogPort;
  readonly #checkpoints: ProjectionCheckpointStorePort;

  constructor(deps: ProjectionRunnerDeps) {
    this.#eventLog = deps.eventLog;
    this.#checkpoints = deps.checkpoints;
  }

  async advance<TState>(definition: ProjectionDefinition<TState>): Promise<ProjectionRun> {
    const checkpoint = await this.#checkpoints.find(definition.name);
    if (!checkpoint) {
      return this.#runFrom(definition, 0, definition.initial);
    }
    return this.#runFrom(definition, checkpoint.lastSeq, definition.parse(checkpoint.state));
  }

  async rebuild<TState>(definition: ProjectionDefinition<TState>): Promise<ProjectionRun> {
    await this.#checkpoints.save({
      name: definition.name,
      lastSeq: 0,
      state: definition.initial,
    });
    return this.#runFrom(definition, 0, definition.initial);
  }

  // A crash mid-pass leaves the old checkpoint in place; the next run redoes the pass.
  async #runFrom<TState>(
    definition: ProjectionDefinition<TState>,
    fromSeq: number,
    state: TState,
  ): Promise<ProjectionRun> {
    let cursor = fromSeq;
    let processed = 0;
    for (;;) {
      const facts = await this.#eventLog.query({
        after: cursor,
        limit: ProjectionRunnerService.pageSize,
      });
      const last = facts[facts.length - 1];
      if (!last) break;
      state = definition.fold(state, facts);
      cursor = last.seq;
      processed += facts.length;
    }
    if (processed > 0) {
      await this.#checkpoints.save({ name: definition.name, lastSeq: cursor, state });
    }
    return { processed, lastSeq: cursor };
  }
}
