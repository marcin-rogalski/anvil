import { describe, expect, it } from 'vitest';
import { MissingRoleError, ResolveRoleUsecase } from './ResolveRoleUsecase.mjs';

const lead = { name: 'lead', model: 'claude-opus-5-5', effort: 'high', owns: 'decomposes' };

describe('ResolveRoleUsecase', () => {
  it('returns the role the store holds', () => {
    const usecase = new ResolveRoleUsecase({ teamRoles: { findTeamRole: () => lead } });
    expect(usecase.resolveRole('lead')).toBe(lead);
  });

  it('throws when the role is absent', () => {
    const usecase = new ResolveRoleUsecase({ teamRoles: { findTeamRole: () => undefined } });
    expect(() => usecase.resolveRole('lead')).toThrow(MissingRoleError);
  });
});
