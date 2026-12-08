import { describe, expect, it } from 'vitest';
import { MissingRoleError } from './ResolveRoleUsecase.mjs';
import { InstallAiTeamUsecase } from './InstallAiTeamUsecase.mjs';

const role = (name) => ({ name, model: 'm', effort: 'high', owns: 'o' });

describe('InstallAiTeamUsecase', () => {
  it('returns every required role when the store holds them all', () => {
    const usecase = new InstallAiTeamUsecase({
      teamRoles: { findTeamRole: (name) => role(name) },
    });
    expect(usecase.installAiTeam().map((found) => found.name)).toEqual([
      'lead',
      'developer',
      'tester',
      'designer',
    ]);
  });

  it('throws when a required role is absent', () => {
    const usecase = new InstallAiTeamUsecase({
      teamRoles: { findTeamRole: (name) => (name === 'tester' ? undefined : role(name)) },
    });
    expect(() => usecase.installAiTeam()).toThrow(MissingRoleError);
  });
});
