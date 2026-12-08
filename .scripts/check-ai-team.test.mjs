import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkAiTeam } from './check-ai-team.mjs';

const ROLES = ['lead', 'developer', 'tester', 'designer'];
const SKILL_SECTIONS = [
  'Asana is the source of truth',
  'No global stages',
  'The cap',
  'Owner gates',
  'Hire and fire',
];

function roleDoc(role) {
  const leadSections =
    role === 'lead'
      ? '\n## Hire\n\nregister and spawn\n\n## Fire\n\nstop and record\n\n## The cap\n\nnever exceed\n'
      : '';
  return [
    '---',
    `role: ${role}`,
    'model: claude-sonnet-5-5',
    'effort: high',
    'owns: does the work',
    '---',
    '',
    `# ${role}`,
    leadSections,
  ].join('\n');
}

function skillDoc() {
  return [
    '---',
    'name: ai-team',
    'description: fixture skill',
    '---',
    '',
    '# The AI team',
    '',
    ...SKILL_SECTIONS.flatMap((section) => [`## ${section}`, '', 'body', '']),
  ].join('\n');
}

function installFullFixture(root) {
  mkdirSync(join(root, '.specs', 'team', 'roles'), { recursive: true });
  for (const role of ROLES) {
    writeFileSync(join(root, '.specs', 'team', 'roles', `${role}.md`), roleDoc(role));
  }
  mkdirSync(join(root, '.claude', 'skills', 'ai-team'), { recursive: true });
  writeFileSync(join(root, '.claude', 'skills', 'ai-team', 'SKILL.md'), skillDoc());
  mkdirSync(join(root, '.specs', 'seams'), { recursive: true });
  writeFileSync(join(root, '.specs', 'seams', 'README.md'), '# Seam docs\n\none doc per change\n');
  writeFileSync(
    join(root, '.specs', 'workflow.md'),
    '# Workflow\n\nroles live in `.specs/team/`\n',
  );
  writeFileSync(join(root, 'AGENTS.md'), '# Agents\n\n| team | `.specs/team/` |\n');
}

describe('check-ai-team', () => {
  let root;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'anvil-ai-team-'));
    installFullFixture(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('passes on a complete install', () => {
    expect(checkAiTeam(root)).toEqual([]);
  });

  it('fails while a role file is missing', () => {
    rmSync(join(root, '.specs', 'team', 'roles', 'designer.md'));
    expect(checkAiTeam(root)).toEqual([
      '.specs/team/roles/designer.md: role not installed: designer',
    ]);
  });

  it('fails while a role file is malformed', () => {
    writeFileSync(
      join(root, '.specs', 'team', 'roles', 'tester.md'),
      '---\nrole: tester\neffort: high\nowns: reviews\n---\n',
    );
    expect(checkAiTeam(root)).toEqual([
      '.specs/team/roles/tester.md: role file tester is malformed: missing model header',
    ]);
  });

  it('fails while the lead file misses a section', () => {
    writeFileSync(
      join(root, '.specs', 'team', 'roles', 'lead.md'),
      roleDoc('lead').replace('## Fire', '## Fired'),
    );
    expect(checkAiTeam(root)).toEqual(['.specs/team/roles/lead.md: missing section ## Fire']);
  });

  it('fails while the world skill misses a section', () => {
    writeFileSync(
      join(root, '.claude', 'skills', 'ai-team', 'SKILL.md'),
      skillDoc().replace('## The cap', '## Limits'),
    );
    expect(checkAiTeam(root)).toEqual([
      '.claude/skills/ai-team/SKILL.md: missing section ## The cap',
    ]);
  });

  it('fails while the seam convention is missing', () => {
    rmSync(join(root, '.specs', 'seams', 'README.md'));
    expect(checkAiTeam(root)).toEqual(['.specs/seams/README.md: missing']);
  });

  it('fails while a pointer line is missing', () => {
    writeFileSync(join(root, 'AGENTS.md'), '# Agents\n\nnothing here\n');
    expect(checkAiTeam(root)).toEqual(['AGENTS.md: no pointer line to .specs/team/']);
  });

  it('exits non-zero while the install is incomplete and zero once complete', () => {
    const validator = join(dirname(fileURLToPath(import.meta.url)), 'check-ai-team.mjs');
    const emptyRoot = mkdtempSync(join(tmpdir(), 'anvil-ai-team-empty-'));
    try {
      const incomplete = spawnSync(process.execPath, [validator, emptyRoot], { encoding: 'utf8' });
      expect(incomplete.status).toBe(1);
      expect(incomplete.stdout).toContain('check-ai-team: FAIL');
      const complete = spawnSync(process.execPath, [validator, root], { encoding: 'utf8' });
      expect(complete.status).toBe(0);
      expect(complete.stdout).toContain('check-ai-team: pass');
    } finally {
      rmSync(emptyRoot, { recursive: true, force: true });
    }
  });
});
