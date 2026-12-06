import { matchesFactTypePattern } from '../../domain/BusFilter';
import type { BusMessage } from '../../domain/BusMessage';
import type { InterruptPolicy } from '../../domain/InterruptPolicy';
import type { InterruptPolicyPort } from '../../application/ports/adapters/InterruptPolicyPort';
import type { CancelRunPort } from '../../application/ports/usecases/CancelRunPort';
import type { EventBus } from '../../application/services/EventBus';
import type { RunRegistry } from '../../application/services/RunRegistry';

// The critical interrupt path: a critical fact the policy names cancels the live runs the
// policy admits, through the same CancelRunUsecase the human stop uses. The interrupt is
// free — latency matters — and the engine's flow.run.cancelled, carrying the fact that
// triggered it, is its log.
export class RunInterruptConsumer {
  readonly #policy: InterruptPolicyPort;
  readonly #runs: RunRegistry;
  readonly #cancelRun: CancelRunPort;

  constructor(deps: {
    bus: EventBus;
    policy: InterruptPolicyPort;
    runs: RunRegistry;
    cancelRun: CancelRunPort;
  }) {
    this.#policy = deps.policy;
    this.#runs = deps.runs;
    this.#cancelRun = deps.cancelRun;
    deps.bus.subscribe({}, (message) => this.#consume(message));
  }

  async #consume(message: BusMessage): Promise<void> {
    if (!('fact' in message)) {
      return;
    }
    const fact = message.fact;
    if (fact.priority !== 'critical') {
      return;
    }
    const policy = await this.#policy.getPolicy();
    if (
      !policy.interruptingFactTypes.some((pattern) => matchesFactTypePattern(pattern, fact.type))
    ) {
      return;
    }
    for (const runId of this.#targetRunIds(policy)) {
      await this.#cancelRun.cancelRun({
        runId,
        reason: `interrupted by ${fact.type} (${fact.id})`,
      });
    }
  }

  #targetRunIds(policy: InterruptPolicy): readonly string[] {
    if (policy.interruptibleFlows.includes('*')) {
      return this.#runs.listRunIds();
    }
    const runIds: string[] = [];
    for (const flowId of policy.interruptibleFlows) {
      runIds.push(...this.#runs.listRunIds(flowId));
    }
    return runIds;
  }
}
