/**
 * A role the AI team installs: which agent runs it and what it owns.
 * @typedef {object} TeamRole
 * @property {string} name
 * @property {string} model
 * @property {string} effort
 * @property {string} owns
 */

/** The roles every install carries, in the order the team names them. */
export const REQUIRED_TEAM_ROLES = Object.freeze(['lead', 'developer', 'tester', 'designer']);
