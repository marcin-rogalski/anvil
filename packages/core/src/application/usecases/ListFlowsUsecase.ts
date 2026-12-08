import type { FlowStorePort } from '../ports/adapters/FlowStorePort';
import type { FlowHead } from '../ports/adapters/FlowStorePort';
import type { FlowListing, ListFlowsPort, ListFlowsResult } from '../ports/usecases/ListFlowsPort';

export class ListFlowsUsecase implements ListFlowsPort {
  readonly #store: FlowStorePort;

  constructor(deps: { store: FlowStorePort }) {
    this.#store = deps.store;
  }

  async listFlows(): Promise<ListFlowsResult> {
    const heads = await this.#store.listHeads();
    const flows: FlowListing[] = [];
    for (const head of heads) {
      const revision = await this.#store.getRevision(head.revisionId);
      // A head whose revision is missing cannot be described; skipping keeps the list
      // alive instead of failing it over one row the store should never produce.
      if (revision === undefined) continue;
      flows.push({
        flowId: head.flowId,
        name: revision.content.name,
        description: revision.content.description,
        status: head.status,
        triggerKind: revision.content.trigger.kind,
        headRevisionId: head.revisionId,
        activeRevisionId: await this.#activeRevisionIdOf(head),
      });
    }
    return { flows };
  }

  // The head has already moved to a proposal when the status is not active, so the running
  // document is the newest revision still marked active — the diff view's "before" side.
  async #activeRevisionIdOf(head: FlowHead): Promise<string | undefined> {
    if (head.status === 'active') {
      return head.revisionId;
    }
    const revisions = await this.#store.listRevisions(head.flowId);
    for (let index = revisions.length - 1; index >= 0; index -= 1) {
      const candidate = revisions[index];
      if (candidate?.status === 'active') {
        return candidate.revisionId;
      }
    }
    return undefined;
  }
}
