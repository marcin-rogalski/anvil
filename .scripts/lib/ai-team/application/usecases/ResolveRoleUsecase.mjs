export class MissingRoleError extends Error {
  constructor(role) {
    super(`role not installed: ${role}`);
    this.name = 'MissingRoleError';
    this.role = role;
  }
}

export class ResolveRoleUsecase {
  #teamRoles;

  constructor(deps) {
    this.#teamRoles = deps.teamRoles;
  }

  resolveRole(role) {
    const found = this.#teamRoles.findTeamRole(role);
    if (found === undefined) {
      throw new MissingRoleError(role);
    }
    return found;
  }
}
