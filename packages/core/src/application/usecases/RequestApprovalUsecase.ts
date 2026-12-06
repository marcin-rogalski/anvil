import { operationIdOf } from '../../domain/ApprovalRequest';
import type { ApprovalGateService } from '../services/ApprovalGateService';
import type {
  RequestApprovalInput,
  RequestApprovalPort,
  RequestApprovalResult,
} from '../ports/usecases/RequestApprovalPort';

export class RequestApprovalUsecase implements RequestApprovalPort {
  readonly #gate: ApprovalGateService;

  constructor(deps: { gate: ApprovalGateService }) {
    this.#gate = deps.gate;
  }

  async requestApproval(input: RequestApprovalInput): Promise<RequestApprovalResult> {
    if (input.origin.kind === 'human') {
      return { status: 'refused', reason: 'humanOrigin' };
    }
    const operationId = operationIdOf(input.subject);
    const decision = await this.#gate.route(operationId, input.origin);
    if (decision.action === 'execute') {
      return { status: 'refused', reason: 'notGated' };
    }
    const request = await this.#gate.propose({
      subject: input.subject,
      operationId,
      operationClass: decision.operationClass,
      origin: input.origin,
      payloadSnapshot: input.payloadSnapshot,
      traceId: input.traceId,
    });
    return { status: 'pending', approvalId: request.id, expiresAt: request.expiresAt };
  }
}
