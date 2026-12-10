import type {
  ApprovalOrigin,
  ApprovalRequest,
  AppPreferencesSaveSnapshot,
  ExtensionRevokeSnapshot,
  SettingsChangeSnapshot,
} from '../../domain/ApprovalRequest';
import { operationIdOf } from '../../domain/ApprovalRequest';
import { APPROVAL_APPROVED, APPROVAL_REJECTED } from '../../domain/FactType';
import { APPROVAL_SOURCE } from '../../domain/SourceRegistry';
import type { ApprovalConfigPort } from '../ports/adapters/ApprovalConfigPort';
import type { ApprovalRequestStorePort } from '../ports/adapters/ApprovalRequestStorePort';
import type { ActivateRevisionPort } from '../ports/usecases/ActivateRevisionPort';
import type {
  DecideApprovalInput,
  DecideApprovalPort,
  DecideApprovalResult,
} from '../ports/usecases/DecideApprovalPort';
import type { GetAppPreferencesPort } from '../ports/usecases/GetAppPreferencesPort';
import type { RevokeExtensionPort } from '../ports/usecases/RevokeExtensionPort';
import type { SaveAppPreferencesPort } from '../ports/usecases/SaveAppPreferencesPort';
import type { SaveExtensionSettingsPort } from '../ports/usecases/SaveExtensionSettingsPort';
import type { OperationClassMap } from '../../domain/OperationClassMap';
import type { ApprovalGateService } from '../services/ApprovalGateService';
import type { EventBus } from '../services/EventBus';

export class DecideApprovalUsecase implements DecideApprovalPort {
  readonly #gate: ApprovalGateService;
  readonly #requests: ApprovalRequestStorePort;
  readonly #bus: EventBus;
  readonly #activateRevision: ActivateRevisionPort;
  readonly #saveExtensionSettings: SaveExtensionSettingsPort;
  readonly #saveAppPreferences: SaveAppPreferencesPort;
  readonly #revokeExtension: RevokeExtensionPort;
  readonly #config: ApprovalConfigPort;
  readonly #getAppPreferences: GetAppPreferencesPort;

  constructor(deps: {
    gate: ApprovalGateService;
    requests: ApprovalRequestStorePort;
    bus: EventBus;
    activateRevision: ActivateRevisionPort;
    saveExtensionSettings: SaveExtensionSettingsPort;
    saveAppPreferences: SaveAppPreferencesPort;
    revokeExtension: RevokeExtensionPort;
    config: ApprovalConfigPort;
    getAppPreferences: GetAppPreferencesPort;
  }) {
    this.#gate = deps.gate;
    this.#requests = deps.requests;
    this.#bus = deps.bus;
    this.#activateRevision = deps.activateRevision;
    this.#saveExtensionSettings = deps.saveExtensionSettings;
    this.#saveAppPreferences = deps.saveAppPreferences;
    this.#revokeExtension = deps.revokeExtension;
    this.#config = deps.config;
    this.#getAppPreferences = deps.getAppPreferences;
  }

  async decideApproval(input: DecideApprovalInput): Promise<DecideApprovalResult> {
    const request = await this.#requests.find(input.approvalId);
    if (request === undefined) {
      return { status: 'refused', reason: 'unknownApproval' };
    }
    if (request.status !== 'pending') {
      return { status: 'refused', reason: 'alreadyDecided' };
    }
    if (await this.#gate.expireIfStale(request)) {
      return { status: 'refused', reason: 'expired' };
    }
    const decidedBy = input.decidedBy ?? { kind: 'human' };
    const decided: ApprovalRequest = {
      ...request,
      status: input.decision === 'approve' ? 'approved' : 'rejected',
      decidedAt: new Date().toISOString(),
      decidedBy,
    };
    await this.#requests.save(decided);
    await this.#bus.emit({
      type: input.decision === 'approve' ? APPROVAL_APPROVED.type : APPROVAL_REJECTED.type,
      source: APPROVAL_SOURCE,
      traceId: request.traceId,
      payload: {
        approvalId: request.id,
        operationId: operationIdOf(request.subject),
        subject: request.subject,
        origin: request.origin,
        decidedBy,
        // The decision resumes through a flow over this fact (ADR-0020): the frozen
        // payload is what the resuming capability executes, and the audit of the decision.
        payloadSnapshot: request.payloadSnapshot,
      },
    });
    if (input.decision === 'approve') {
      await this.#applyGrant(request, input.grant, decidedBy);
      await this.#execute(decided);
    }
    return { status: 'decided', approval: decided };
  }

  // A grant attaches only to an operation approval — the gate asked by operation id —
  // and lands where its scope lives: the session in the gate, the persistent one in the
  // preferences, whose own fact the preferences usecase appends.
  async #applyGrant(
    request: ApprovalRequest,
    grant: DecideApprovalInput['grant'],
    decidedBy: ApprovalOrigin,
  ): Promise<void> {
    if (grant === undefined || request.subject.kind !== 'operation') {
      return;
    }
    const operationId = request.subject.operationId;
    if (grant === 'session') {
      this.#gate.grantOperationForSession(operationId);
      return;
    }
    const { alwaysApprovedOperationIds } = await this.#getAppPreferences.getAppPreferences();
    if (alwaysApprovedOperationIds.includes(operationId)) {
      return;
    }
    await this.#saveAppPreferences.saveAppPreferences({
      changes: { alwaysApprovedOperationIds: [...alwaysApprovedOperationIds, operationId] },
      origin: decidedBy,
      traceId: request.traceId,
    });
  }

  // The snapshots were frozen by the gate's own propose callers, so the casts name
  // shapes this codebase wrote; an unusable snapshot leaves the outcome fact missing.
  async #execute(request: ApprovalRequest): Promise<void> {
    // The decision IS the routing: a frozen action re-routed with the decider's origin
    // would propose again and nothing executes — the facts record who decided.
    const origin = { kind: 'human' } as const;
    switch (request.subject.kind) {
      case 'flowRevision':
        await this.#activateRevision.activateRevision({
          revisionId: request.subject.revisionId,
          traceId: request.traceId,
          origin,
        });
        return;
      case 'settingsChange': {
        const snapshot = request.payloadSnapshot as SettingsChangeSnapshot;
        await this.#saveExtensionSettings.saveExtensionSettings({
          extensionId: request.subject.extensionId,
          values: snapshot.values,
          origin,
        });
        return;
      }
      case 'operation':
        await this.#executeOperation(request, request.subject.operationId);
        return;
    }
  }

  async #executeOperation(request: ApprovalRequest, operationId: string): Promise<void> {
    switch (operationId) {
      case 'approval.classMap.set':
        await this.#config.saveOperationClasses(request.payloadSnapshot as OperationClassMap);
        return;
      case 'extension.revoke': {
        const snapshot = request.payloadSnapshot as ExtensionRevokeSnapshot;
        if (typeof snapshot.extensionId !== 'string') {
          return;
        }
        await this.#revokeExtension.revokeExtension({
          extensionId: snapshot.extensionId,
          traceId: request.traceId,
        });
        return;
      }
      case 'app.preferences.save': {
        const snapshot = request.payloadSnapshot as AppPreferencesSaveSnapshot;
        await this.#saveAppPreferences.saveAppPreferences({
          changes: snapshot.changes,
          origin: { kind: 'human' },
          traceId: request.traceId,
        });
        return;
      }
      default:
        return;
    }
  }
}
