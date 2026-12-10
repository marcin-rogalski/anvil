// The AI-team install check: it fails while the role files, the world skill, the seam
// convention or the pointer lines are missing, and passes once they exist and parse.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { composedUsecases } from './lib/ai-team/composedUsecases.mjs';
import { SeamNotFoundError } from './lib/ai-team/application/usecases/GetSeamUsecase.mjs';
import { REQUIRED_TEAM_ROLES } from './lib/ai-team/domain/TeamRole.mjs';

const SKILL_PATH = join('.claude', 'skills', 'ai-team', 'SKILL.md');
const SKILL_SECTIONS = [
  'Asana is the source of truth',
  'No global stages',
  'The cap',
  'Owner gates',
  'Hire and fire',
];
const LEAD_SECTIONS = ['Hire', 'Fire', 'The cap'];
const TEAM_HOME_MARKER = '.specs/team/';
const POINTER_FILES = [join('.specs', 'workflow.md'), 'AGENTS.md'];

// The root defaults to the repository root; a caller may pass one, and the tests do,
// to point the checks at a fixture tree.
const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function sectionLines(content) {
  return content.split('\n').map((line) => line.trim());
}

export function checkAiTeam(root) {
  const failures = [];
  const { resolveRole: resolveRoleUsecase, getSeam: getSeamUsecase } = composedUsecases(root);

  for (const role of REQUIRED_TEAM_ROLES) {
    try {
      resolveRoleUsecase.resolveRole(role);
    } catch (error) {
      failures.push(`.specs/team/roles/${role}.md: ${error.message}`);
    }
  }

  const leadPath = join(root, '.specs', 'team', 'roles', 'lead.md');
  if (existsSync(leadPath)) {
    const leadLines = sectionLines(readFileSync(leadPath, 'utf8'));
    for (const section of LEAD_SECTIONS) {
      if (!leadLines.includes(`## ${section}`)) {
        failures.push(`.specs/team/roles/lead.md: missing section ## ${section}`);
      }
    }
  }

  const skillPath = join(root, SKILL_PATH);
  if (!existsSync(skillPath)) {
    failures.push(`${SKILL_PATH}: missing`);
  } else {
    const skillLines = sectionLines(readFileSync(skillPath, 'utf8'));
    for (const section of SKILL_SECTIONS) {
      if (!skillLines.includes(`## ${section}`)) {
        failures.push(`${SKILL_PATH}: missing section ## ${section}`);
      }
    }
  }

  try {
    if (getSeamUsecase.getSeam('README').trim() === '') {
      failures.push('.specs/seams/README.md: empty');
    }
  } catch (error) {
    if (error instanceof SeamNotFoundError) {
      failures.push('.specs/seams/README.md: missing');
    } else {
      throw error;
    }
  }

  for (const file of POINTER_FILES) {
    const path = join(root, file);
    if (!existsSync(path)) {
      failures.push(`${file}: missing`);
      continue;
    }
    const lines = readFileSync(path, 'utf8').split('\n');
    if (!lines.some((line) => line.includes(TEAM_HOME_MARKER))) {
      failures.push(`${file}: no pointer line to ${TEAM_HOME_MARKER}`);
    }
  }

  return failures;
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = process.argv[2] ?? repoRoot;
  const failures = checkAiTeam(root);
  for (const failure of failures) {
    console.log(`check-ai-team: FAIL ${failure}`);
  }
  if (failures.length > 0) {
    console.log(`check-ai-team: ${failures.length} problem(s)`);
    process.exit(1);
  }
  console.log(
    `check-ai-team: pass (${REQUIRED_TEAM_ROLES.length} role files, world skill, ` +
      'seam convention, pointer lines)',
  );
}
