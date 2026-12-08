import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export class MalformedRoleError extends Error {
  constructor(role, reason) {
    super(`role file ${role} is malformed: ${reason}`);
    this.name = 'MalformedRoleError';
    this.role = role;
  }
}

export class FsTeamRoleStore {
  #root;

  constructor(root) {
    this.#root = root;
  }

  findTeamRole(role) {
    const path = join(this.#root, '.specs', 'team', 'roles', `${role}.md`);
    if (!existsSync(path)) {
      return undefined;
    }
    return this.#parse(role, readFileSync(path, 'utf8'));
  }

  #parse(role, content) {
    const lines = content.split('\n');
    if (lines[0]?.trim() !== '---') {
      throw new MalformedRoleError(role, 'no frontmatter fence');
    }
    const headers = {};
    let closed = false;
    for (const line of lines.slice(1)) {
      if (line.trim() === '---') {
        closed = true;
        break;
      }
      const header = /^([A-Za-z]+):\s*(.*)$/.exec(line);
      if (header !== null) {
        headers[header[1]] = header[2].trim();
      }
    }
    if (!closed) {
      throw new MalformedRoleError(role, 'frontmatter fence never closes');
    }
    for (const key of ['role', 'model', 'effort', 'owns']) {
      if (!headers[key]) {
        throw new MalformedRoleError(role, `missing ${key} header`);
      }
    }
    if (headers.role !== role) {
      throw new MalformedRoleError(role, `names role ${headers.role}, not ${role}`);
    }
    return { name: headers.role, model: headers.model, effort: headers.effort, owns: headers.owns };
  }
}
