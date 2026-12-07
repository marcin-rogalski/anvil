import { describe, expect, it } from 'vitest';
import { NEVER_EXPIRES_AT, isNeverExpiring } from './ApprovalRequest';

describe('isNeverExpiring', () => {
  it('is true only for the never-expiring instant', () => {
    expect(isNeverExpiring(NEVER_EXPIRES_AT)).toBe(true);
    expect(isNeverExpiring('2026-12-08T07:44:18.204Z')).toBe(false);
  });
});
