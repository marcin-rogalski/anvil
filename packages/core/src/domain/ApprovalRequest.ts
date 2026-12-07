/** Where a gated operation came from: a human at the surface, or an agent proposing. */
export type ApprovalOrigin =
  | { readonly kind: 'human' }
  | { readonly kind: 'agent'; readonly agentId: string };

/** What the proposal asks to execute once a human decides. */
export type ApprovalSubject =
  | { readonly kind: 'flowRevision'; readonly flowId: string; readonly revisionId: string }
  | { readonly kind: 'settingsChange'; readonly extensionId: string }
  | { readonly kind: 'operation'; readonly operationId: string };

/** The `expiresAt` of a request that never expires: the last instant a date can hold. */
export const NEVER_EXPIRES_AT = '9999-12-31T23:59:59.999Z';

export function isNeverExpiring(expiresAt: string): boolean {
  return expiresAt === NEVER_EXPIRES_AT;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

/** The operation id a subject proposes under — the key the class map is read by. */
export function operationIdOf(subject: ApprovalSubject): string {
  switch (subject.kind) {
    case 'flowRevision':
      return 'flow.activate';
    case 'settingsChange':
      return 'extension.settings.save';
    case 'operation':
      return subject.operationId;
  }
}

/** The validated values a settings-change proposal will save once approved. */
export interface SettingsChangeSnapshot {
  readonly values: Record<string, unknown>;
}

/** The extension an operation proposal will revoke once approved. */
export interface ExtensionRevokeSnapshot {
  readonly extensionId: string;
}

/** The validated preference fields an app-preferences proposal will save once approved. */
export interface AppPreferencesSaveSnapshot {
  readonly changes: unknown;
}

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
