import { FLOW_DEACTIVATED, FLOW_REJECTED } from '../../domain/FactType';
import { FLOW_SOURCE } from '../../domain/SourceRegistry';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';
import type {
  DeactivateFlowInput,
  DeactivateFlowPort,
  DeactivateFlowResult,
} from '../ports/usecases/DeactivateFlowPort';
import type { EventBus } from '../services/EventBus';

export class DeactivateFlowUsecase implements DeactivateFlowPort {
  readonly #store: FlowStorePort;
  readonly #bus: EventBus;

  constructor(deps: { store: FlowStorePort; bus: EventBus }) {
    this.#store = deps.store;
    this.#bus = deps.bus;
  }

  async deactivateFlow(input: DeactivateFlowInput): Promise<DeactivateFlowResult> {
    const head = await this.#store.findHead(input.flowId);
    if (!head) {
      return this.#reject(input, 'unknownFlow');
    }
    const updated = await this.#store.setHead({
      flowId: input.flowId,
      revisionId: head.revisionId,
      status: 'inactive',
    });
    await this.#bus.emit({
      type: FLOW_DEACTIVATED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: input.flowId, revisionId: head.revisionId },
    });
    return { status: 'deactivated', head: updated };
  }

  async #reject(input: DeactivateFlowInput, reason: string): Promise<DeactivateFlowResult> {
    await this.#bus.emit({
      type: FLOW_REJECTED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: input.flowId, reason },
    });
    return { status: 'rejected', reason };
  }
}
