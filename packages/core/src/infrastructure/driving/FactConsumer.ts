import type { StartFlowRunPort } from '../../application/ports/usecases/StartFlowRunPort';
import type { TriggerMatcher } from '../../application/services/TriggerMatcher';
import type { EventBus } from '../../application/services/EventBus';
import type { BusMessage } from '../../domain/BusMessage';
import type { Fact } from '../../domain/Fact';

// The bus-side trigger: every recorded fact goes to the matcher, and every active flow
// whose event trigger matches starts a run carrying that fact. Fan-out is inherent — one
// fact can start many runs, and each run is independent.
export class FactConsumer {
  readonly #matcher: TriggerMatcher;
  readonly #startFlowRun: StartFlowRunPort;

  constructor(deps: {
    bus: EventBus;
    matcher: TriggerMatcher;
    startFlowRun: StartFlowRunPort;
  }) {
    this.#matcher = deps.matcher;
    this.#startFlowRun = deps.startFlowRun;
    deps.bus.subscribe({}, (message) => this.#consume(message));
  }

  #consume(message: BusMessage): Promise<void> | void {
    if (!('fact' in message)) {
      return;
    }
    return this.#startRuns(message.fact);
  }

  async #startRuns(fact: Fact): Promise<void> {
    const matches = await this.#matcher.matchFact(fact);
    await Promise.all(
      matches.map((match) => this.#startFlowRun.startFlowRun({ flowId: match.flowId, fact })),
    );
  }
}
