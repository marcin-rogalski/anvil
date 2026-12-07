import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APP_PREFERENCES,
  appPreferenceChangesSchema,
  calculateAppPreferencesFromStored,
  findAppPreferenceChangesFromApproval,
} from './AppPreferences';
import type { ApprovalRequest } from './ApprovalRequest';

describe('calculateAppPreferencesFromStored', () => {
  it('answers the defaults while nothing is stored', () => {
    expect(calculateAppPreferencesFromStored({})).toEqual(DEFAULT_APP_PREFERENCES);
  });

  it('overlays every stored field that parses', () => {
    expect(
      calculateAppPreferencesFromStored({ theme: 'light', approvalExpiryMinutes: null }),
    ).toEqual({ ...DEFAULT_APP_PREFERENCES, theme: 'light', approvalExpiryMinutes: null });
  });

  it('keeps the system theme choice', () => {
    expect(calculateAppPreferencesFromStored({ theme: 'system' })).toEqual({
      ...DEFAULT_APP_PREFERENCES,
      theme: 'system',
    });
  });

  it('falls back to the default for a field that fails its schema', () => {
    expect(
      calculateAppPreferencesFromStored({ theme: 'sepia', showApprovalPrompt: false }),
    ).toEqual({ ...DEFAULT_APP_PREFERENCES, showApprovalPrompt: false });
  });

  it('ignores an unknown field and a stored openAtLogin', () => {
    expect(calculateAppPreferencesFromStored({ fontSize: 14, openAtLogin: true })).toEqual(
      DEFAULT_APP_PREFERENCES,
    );
  });
});

describe('the approval expiry', () => {
  it('accepts a year and refuses a minute more', () => {
    expect(appPreferenceChangesSchema.safeParse({ approvalExpiryMinutes: 525_600 }).success).toBe(
      true,
    );
    expect(appPreferenceChangesSchema.safeParse({ approvalExpiryMinutes: 525_601 }).success).toBe(
      false,
    );
  });
});

const approvalOf = (
  subject: ApprovalRequest['subject'],
  payloadSnapshot: unknown,
): ApprovalRequest => ({
  id: 'approval-1',
  subject,
  origin: { kind: 'agent', agentId: 'claude-code' },
  requestedAt: '2026-12-07T10:00:00.000Z',
  expiresAt: '2026-12-07T11:00:00.000Z',
  status: 'pending',
  payloadSnapshot,
  traceId: 'trace-1',
});

const saveSubject = { kind: 'operation', operationId: 'app.preferences.save' } as const;

describe('findAppPreferenceChangesFromApproval', () => {
  it('answers the changes a preferences proposal froze', () => {
    expect(
      findAppPreferenceChangesFromApproval(
        approvalOf(saveSubject, { changes: { theme: 'light', listenerPort: 8080 } }),
      ),
    ).toEqual({ theme: 'light', listenerPort: 8080 });
  });

  it.each([
    ['a snapshot of another shape', saveSubject, { extensionId: 'chat' }],
    ['no snapshot', saveSubject, undefined],
    ['changes that fail the schema', saveSubject, { changes: { theme: 'sepia' } }],
    ['changes with an unknown field', saveSubject, { changes: { fontSize: 14 } }],
    [
      'another operation',
      { kind: 'operation', operationId: 'extension.revoke' } as const,
      { changes: { theme: 'light' } },
    ],
    [
      'a settings change',
      { kind: 'settingsChange', extensionId: 'chat' } as const,
      { changes: { theme: 'light' } },
    ],
  ])('answers undefined for %s', (_name, subject, snapshot) => {
    expect(findAppPreferenceChangesFromApproval(approvalOf(subject, snapshot))).toBeUndefined();
  });
});
