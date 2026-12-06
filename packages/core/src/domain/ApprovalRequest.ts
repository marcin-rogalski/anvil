/** Where a gated operation came from: a human at the surface, or an agent proposing. */
export type ApprovalOrigin =
  | { readonly kind: 'human' }
  | { readonly kind: 'agent'; readonly agentId: string };

/** What the proposal asks to execute once a human decides. */
export type ApprovalSubject =
  | { readonly kind: 'flowRevision'; readonly flowId: string; readonly revisionId: string }
  | { readonly kind: 'settingsChange'; readonly extensionId: string }
  | { readonly kind: 'operation'; readonly operationId: string };

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

/**
 * A gated operation a non-human origin proposed; nothing has executed while it is
 * `pending`, and an expired request can never execute.
 */
export interface ApprovalRequest {
  readonly id: string;
  readonly subject: ApprovalSubject;
  readonly origin: ApprovalOrigin;
  readonly requestedAt: string;
  readonly expiresAt: string;
  readonly status: ApprovalStatus;
  /** The input the approved action will execute with, frozen at proposal time. */
  readonly payloadSnapshot: unknown;
  readonly traceId: string;
  readonly decidedAt?: string | undefined;
  readonly decidedBy?: ApprovalOrigin | undefined;
}
