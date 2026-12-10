import { run, runCaptured } from './lib/run.mjs';

const { code: stagedCode, output: stagedOutput } = runCaptured('git', [
  'diff',
  '--cached',
  '--name-only',
  '--diff-filter=ACMR',
]);
if (stagedCode !== 0) process.exit(stagedCode);
const staged = stagedOutput
  .split('\n')
  .map((line) => line.trim())
  .filter(Boolean);

let failed = 0;
const step = (name, code) => {
  console.log(`pre-commit ${name}: ${code === 0 ? 'pass' : 'FAIL'}`);
  if (code !== 0) failed += 1;
};

step('lint-staged', run('pnpm', ['exec', 'biome', 'check', '--staged']));
step('typecheck', run('pnpm', ['exec', 'tsc', '-b']));

const projects = new Set();
for (const file of staged) {
  if (file.startsWith('packages/core/')) projects.add('core');
  else if (file.startsWith('packages/sdk/')) projects.add('sdk');
  else if (file.startsWith('packages/ui/')) projects.add('ui');
  else if (file.startsWith('extensions/')) projects.add('extensions');
  else if (file.startsWith('src/')) projects.add('app');
  else if (file.startsWith('.scripts/')) projects.add('scripts');
}
if (projects.size === 0) {
  console.log('pre-commit test: skip (no staged files under a test project)');
} else {
  const args = ['exec', 'vitest', 'run', ...[...projects].flatMap((p) => ['--project', p])];
  step('test', run('pnpm', args));
}

process.exit(failed === 0 ? 0 : 1);
