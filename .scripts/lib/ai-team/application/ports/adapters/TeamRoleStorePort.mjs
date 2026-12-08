/**
 * The team's role store: which role files an install carries.
 * `findTeamRole` returns undefined when the role file is absent.
 * @typedef {object} TeamRoleStorePort
 * @property {(role: string) => (import('../../../domain/TeamRole.mjs').TeamRole | undefined)} findTeamRole
 */
