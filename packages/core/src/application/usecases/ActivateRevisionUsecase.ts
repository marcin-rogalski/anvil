import { FLOW_ACTIVATED, FLOW_REJECTED } from '../../domain/FactType';
import { FLOW_SOURCE } from '../../domain/SourceRegistry';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';
import type {
  ActivateRevisionInput,
  ActivateRevisionPort,
  ActivateRevisionResult,
} from '../ports/usecases/ActivateRevisionPort';
import type { EventBus } from '../services/EventBus';

export class ActivateRevisionUsecase implements ActivateRevisionPort {
  readonly #store: FlowStorePort;
  readonly #bus: EventBus;

  constructor(deps: { store: FlowStorePort; bus: EventBus }) {
    this.#store = deps.store;
    this.#bus = deps.bus;
  }

  async activateRevision(input: ActivateRevisionInput): Promise<ActivateRevisionResult> {
    const revision = await this.#store.getRevision(input.revisionId);
    if (!revision) {
      return this.#reject(input, 'unknownRevision');
    }
    const head = await this.#store.setHead({
      flowId: revision.flowId,
      revisionId: revision.revisionId,
      status: 'active',
    });
    await this.#bus.emit({
      type: FLOW_ACTIVATED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: revision.flowId, revisionId: revision.revisionId },
    });
    return { status: 'activated', revision, head };
  }

  async #reject(input: ActivateRevisionInput, reason: string): Promise<ActivateRevisionResult> {
    await this.#bus.emit({
      type: FLOW_REJECTED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: '', revisionId: input.revisionId, reason },
    });
    return { status: 'rejected', reason };
  }
}
