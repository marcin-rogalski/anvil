import type { ApprovalRequest } from '../../domain/ApprovalRequest';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { ListApprovalsPort, ListApprovalsResult } from '../ports/usecases/ListApprovalsPort';
import type { ApprovalGateService } from '../services/ApprovalGateService';

export class ListApprovalsUsecase implements ListApprovalsPort {
  readonly #gate: ApprovalGateService;
  readonly #requests: ApprovalRequestStorePort;

  constructor(deps: { gate: ApprovalGateService; requests: ApprovalRequestStorePort }) {
    this.#gate = deps.gate;
    this.#requests = deps.requests;
  }

  async listApprovals(): Promise<ListApprovalsResult> {
    const pending = await this.#requests.listPending();
    const fresh: ApprovalRequest[] = [];
    for (const request of pending) {
      // Expiring on the way out keeps the list honest without a sweeper timer.
      if (await this.#gate.expireIfStale(request)) {
        continue;
      }
      fresh.push(request);
    }
    return { approvals: fresh };
  }
}
