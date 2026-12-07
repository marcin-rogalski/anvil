import { randomUUID } from 'node:crypto';

import {
  NEVER_EXPIRES_AT,
  type ApprovalOrigin,
  type ApprovalRequest,
  type ApprovalSubject,
} from '../../domain/ApprovalRequest';
import { calculateAppPreferencesFromStored } from '../../domain/AppPreferences';
import { classifyOperation, type OperationClass } from '../../domain/OperationClassMap';
import { APPROVAL_EXPIRED, APPROVAL_PENDING } from '../../domain/FactType';
import { APPROVAL_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalConfigPort } from '../ports/adapters/ApprovalConfigPort';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { AppPreferenceStorePort } from '../ports/adapters/AppPreferenceStorePort';
import type { EventBus } from './EventBus';

export type GateDecision =
  | { readonly action: 'execute' }
  | { readonly action: 'propose'; readonly operationClass: OperationClass };

export interface ProposeInput {
  readonly subject: ApprovalSubject;
  readonly operationId: string;
  readonly operationClass: OperationClass;
  readonly origin: ApprovalOrigin;
  readonly payloadSnapshot: unknown;
  readonly traceId: string;
}

/**
 * Decides what runs and what waits: a free operation, or any human-originated one,
 * executes; a gated or humanAlways operation from an agent becomes a pending proposal.
 */
export class ApprovalGateService {
  readonly #config: ApprovalConfigPort;
  readonly #requests: ApprovalRequestStorePort;
  readonly #bus: EventBus;
  readonly #preferenceStore: AppPreferenceStorePort;

  constructor(deps: {
    config: ApprovalConfigPort;
    requests: ApprovalRequestStorePort;
    bus: EventBus;
    preferenceStore: AppPreferenceStorePort;
  }) {
    this.#config = deps.config;
    this.#requests = deps.requests;
    this.#bus = deps.bus;
    this.#preferenceStore = deps.preferenceStore;
  }

  async route(operationId: string, origin: ApprovalOrigin): Promise<GateDecision> {
    const map = await this.#config.getOperationClasses();
    const operationClass = classifyOperation(map, operationId);
    if (operationClass === 'free' || origin.kind === 'human') {
      return { action: 'execute' };
    }
    return { action: 'propose', operationClass };
  }

  async propose(input: ProposeInput): Promise<ApprovalRequest> {
    const now = new Date();
    const { approvalExpiryMinutes } = calculateAppPreferencesFromStored(
      await this.#preferenceStore.get(),
    );
    const request: ApprovalRequest = {
      id: randomUUID(),
      subject: input.subject,
      origin: input.origin,
      requestedAt: now.toISOString(),
      expiresAt:
        approvalExpiryMinutes === null
          ? NEVER_EXPIRES_AT
          : new Date(now.getTime() + approvalExpiryMinutes * 60_000).toISOString(),
      status: 'pending',
      payloadSnapshot: input.payloadSnapshot,
      traceId: input.traceId,
    };
    await this.#requests.save(request);
    await this.#bus.emit({
      type: APPROVAL_PENDING.type,
      source: APPROVAL_SOURCE,
      traceId: input.traceId,
      priority: input.operationClass === 'humanAlways' ? 'critical' : undefined,
      payload: {
        approvalId: request.id,
        operationId: input.operationId,
        subject: request.subject,
        origin: request.origin,
        expiresAt: request.expiresAt,
      },
    });
    return request;
  }

  async expireIfStale(request: ApprovalRequest): Promise<boolean> {
    if (request.status !== 'pending' || new Date() <= new Date(request.expiresAt)) {
      return false;
    }
    const expired: ApprovalRequest = { ...request, status: 'expired' };
    await this.#requests.save(expired);
    await this.#bus.emit({
      type: APPROVAL_EXPIRED.type,
      source: APPROVAL_SOURCE,
      traceId: request.traceId,
      payload: {
        approvalId: request.id,
        subject: request.subject,
        origin: request.origin,
      },
    });
    return true;
  }
}
