import { FLOW_REJECTED, FLOW_REVERTED } from '../../domain/FactType';
import { FLOW_SOURCE } from '../../domain/SourceRegistry';
import type { FlowStorePort } from '../ports/adapters/FlowStorePort';
import type {
  RevertToRevisionInput,
  RevertToRevisionPort,
  RevertToRevisionResult,
} from '../ports/usecases/RevertToRevisionPort';
import type { EventBus } from '../services/EventBus';

export class RevertToRevisionUsecase implements RevertToRevisionPort {
  readonly #store: FlowStorePort;
  readonly #bus: EventBus;

  constructor(deps: { store: FlowStorePort; bus: EventBus }) {
    this.#store = deps.store;
    this.#bus = deps.bus;
  }

  async revertToRevision(input: RevertToRevisionInput): Promise<RevertToRevisionResult> {
    const revision = await this.#store.getRevision(input.revisionId);
    if (!revision) {
      return this.#reject(input, 'unknownRevision');
    }
    // The head takes the target revision's status: reverting to a proposed shape
    // parks the head at proposed, and the shape fires nothing until it is activated.
    const head = await this.#store.setHead({
      flowId: revision.flowId,
      revisionId: revision.revisionId,
      status: revision.status,
    });
    await this.#bus.emit({
      type: FLOW_REVERTED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: revision.flowId, revisionId: revision.revisionId },
    });
    return { status: 'reverted', revision, head };
  }

  async #reject(input: RevertToRevisionInput, reason: string): Promise<RevertToRevisionResult> {
    await this.#bus.emit({
      type: FLOW_REJECTED.type,
      source: FLOW_SOURCE,
      traceId: input.traceId,
      payload: { flowId: '', revisionId: input.revisionId, reason },
    });
    return { status: 'rejected', reason };
  }
}
