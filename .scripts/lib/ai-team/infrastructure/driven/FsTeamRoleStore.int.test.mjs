import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FsTeamRoleStore, MalformedRoleError } from './FsTeamRoleStore.mjs';

describe('FsTeamRoleStore', () => {
  let root;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'anvil-role-store-'));
    mkdirSync(join(root, '.specs', 'team', 'roles'), { recursive: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (name, content) =>
    writeFileSync(join(root, '.specs', 'team', 'roles', `${name}.md`), content);

  it('reads a role file into a TeamRole', () => {
    write(
      'lead',
      '---\nrole: lead\nmodel: claude-opus-5-5\neffort: high\nowns: decomposes\n---\n\n# Lead\n',
    );
    expect(new FsTeamRoleStore(root).findTeamRole('lead')).toEqual({
      name: 'lead',
      model: 'claude-opus-5-5',
      effort: 'high',
      owns: 'decomposes',
    });
  });

  it('returns undefined when the role file is absent', () => {
    expect(new FsTeamRoleStore(root).findTeamRole('designer')).toBeUndefined();
  });

  it('throws when a header is missing', () => {
    write('tester', '---\nrole: tester\neffort: high\nowns: reviews\n---\n');
    expect(() => new FsTeamRoleStore(root).findTeamRole('tester')).toThrow(MalformedRoleError);
  });

  it('throws when the file names a different role', () => {
    write('developer', '---\nrole: tester\nmodel: m\neffort: high\nowns: o\n---\n');
    expect(() => new FsTeamRoleStore(root).findTeamRole('developer')).toThrow(MalformedRoleError);
  });
});
