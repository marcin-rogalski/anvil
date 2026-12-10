import { REQUIRED_TEAM_ROLES } from '../../domain/TeamRole.mjs';
import { MissingRoleError } from './ResolveRoleUsecase.mjs';

export class InstallAiTeamUsecase {
  #teamRoles;

  constructor(deps) {
    this.#teamRoles = deps.teamRoles;
  }

  installAiTeam() {
    const installed = [];
    for (const role of REQUIRED_TEAM_ROLES) {
      const found = this.#teamRoles.findTeamRole(role);
      if (found === undefined) {
        throw new MissingRoleError(role);
      }
      installed.push(found);
    }
    return installed;
  }
}
