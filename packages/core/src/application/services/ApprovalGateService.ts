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
 * executes; so does a gated agent operation the human granted. A `humanAlways` operation
 * from an agent always becomes a pending proposal — the class map owns what needs a human.
 */
export class ApprovalGateService {
  readonly #config: ApprovalConfigPort;
  readonly #requests: ApprovalRequestStorePort;
  readonly #bus: EventBus;
  readonly #preferenceStore: AppPreferenceStorePort;
  // Session grants die with the process; persistent grants live in the app preferences.
  readonly #sessionGrants = new Set<string>();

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
    if (operationClass === 'gated' && (await this.#isGranted(operationId))) {
      return { action: 'execute' };
    }
    return { action: 'propose', operationClass };
  }

  grantOperationForSession(operationId: string): void {
    this.#sessionGrants.add(operationId);
  }

  async getOperationClass(operationId: string): Promise<OperationClass> {
    return classifyOperation(await this.#config.getOperationClasses(), operationId);
  }

  async #isGranted(operationId: string): Promise<boolean> {
    if (this.#sessionGrants.has(operationId)) {
      return true;
    }
    const { alwaysApprovedOperationIds } = calculateAppPreferencesFromStored(
      await this.#preferenceStore.get(),
    );
    return alwaysApprovedOperationIds.includes(operationId);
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
        // The refusal resumes through a flow over this fact like the decision does, and
        // the flow routes the result back through the frozen coordinates.
        payloadSnapshot: request.payloadSnapshot,
      },
    });
    return true;
  }
}
