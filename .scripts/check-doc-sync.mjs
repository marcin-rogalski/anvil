import { readFileSync } from 'node:fs';
import { runCaptured } from './lib/run.mjs';

// prepare-commit-msg hands git's message file to the hook; lefthook does not
// substitute a placeholder, so resolve it the way git itself names it.
const messagePath =
  process.argv[2] ??
  runCaptured('git', ['rev-parse', '--git-path', 'COMMIT_EDITMSG']).output.trim();

const message = readFileSync(messagePath, 'utf8');
const { code, output } = runCaptured('git', [
  'diff',
  '--cached',
  '--name-only',
  '--diff-filter=ACMR',
]);
if (code !== 0) process.exit(code);
const staged = output
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);

const behavior = staged.filter(
  (file) => file.startsWith('src/') || /^packages\/[^/]+\/src\//.test(file),
);
if (behavior.length === 0) process.exit(0);
if (staged.includes('CHANGELOG.md')) process.exit(0);
if (message.includes('[no-changelog]')) process.exit(0);

console.log(
  `check-doc-sync: FAIL commit touches ${behavior.join(', ')} without a CHANGELOG.md ` +
    'update or a [no-changelog] marker in the commit body (.specs/workflow.md)',
);
process.exit(1);
