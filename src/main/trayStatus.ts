import type { FactDto } from '@anvil/sdk';
import {
  APPROVAL_APPROVED,
  APPROVAL_EXPIRED,
  APPROVAL_PENDING,
  APPROVAL_REJECTED,
  FLOW_RUN_CANCELLED,
  FLOW_RUN_COMPLETED,
  FLOW_RUN_FAILED,
  FLOW_RUN_STARTED,
} from '@anvil/core';

export type TrayState = 'idle' | 'active' | 'pending';

/** The tray shows the loudest thing the core is doing: a waiting human decision beats a
 * running flow, which beats an idle core. Facts open and close what the sets hold. */
export class TrayStatus {
  #activeRuns = new Set<string>();
  #pendingApprovals = new Set<string>();

  record(fact: FactDto): void {
    const id = idOf(fact);
    if (id === undefined) return;
    if (fact.type === FLOW_RUN_STARTED.type) {
      this.#activeRuns.add(id);
      return;
    }
    if (isRunTerminal(fact.type)) {
      this.#activeRuns.delete(id);
      return;
    }
    if (fact.type === APPROVAL_PENDING.type) {
      this.#pendingApprovals.add(id);
      return;
    }
    if (isApprovalTerminal(fact.type)) this.#pendingApprovals.delete(id);
  }

  /** Approvals proposed before startup never cross the event bus; seed them from the store. */
  seedPendingApprovals(ids: readonly string[]): void {
    for (const id of ids) this.#pendingApprovals.add(id);
  }

  get state(): TrayState {
    if (this.#pendingApprovals.size > 0) return 'pending';
    if (this.#activeRuns.size > 0) return 'active';
    return 'idle';
  }
}

function isRunTerminal(type: string): boolean {
  return (
    type === FLOW_RUN_COMPLETED.type ||
    type === FLOW_RUN_FAILED.type ||
    type === FLOW_RUN_CANCELLED.type
  );
}

function isApprovalTerminal(type: string): boolean {
  return (
    type === APPROVAL_APPROVED.type ||
    type === APPROVAL_REJECTED.type ||
    type === APPROVAL_EXPIRED.type
  );
}

function idOf(fact: FactDto): string | undefined {
  const payload: unknown = fact.payload;
  if (typeof payload !== 'object' || payload === null) return undefined;
  const { runId, approvalId } = payload as { runId?: unknown; approvalId?: unknown };
  if (typeof runId === 'string') return runId;
  if (typeof approvalId === 'string') return approvalId;
  return undefined;
}
