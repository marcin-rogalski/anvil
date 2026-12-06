import { mkdirSync, writeFileSync } from 'node:fs';
import { runCaptured } from './lib/run.mjs';

const runId = new Date().toISOString().replace(/[:.]/g, '-');
const reportDir = `reports/verify/${runId}`;

const gates = [
  { name: 'typecheck', command: 'pnpm', args: ['exec', 'tsc', '-b'] },
  { name: 'lint', command: 'pnpm', args: ['exec', 'biome', 'lint', '.'] },
  { name: 'format-check', command: 'pnpm', args: ['exec', 'biome', 'format', '.'] },
  { name: 'check-agents', command: 'node', args: ['.scripts/check-agents.mjs'] },
  { name: 'test', command: 'pnpm', args: ['exec', 'vitest', 'run'] },
  { name: 'e2e', command: 'node', args: ['.scripts/e2e.mjs'] },
  { name: 'awaiting-backend', command: 'node', args: ['.scripts/check-awaiting-backend.mjs'] },
  { name: 'knip', command: 'pnpm', args: ['exec', 'knip'] },
  { name: 'contrast', command: 'node', args: ['.scripts/check-contrast.mjs'] },
];

mkdirSync(reportDir, { recursive: true });

let failed = 0;
for (const gate of gates) {
  const { code, output } = runCaptured(gate.command, gate.args);
  writeFileSync(`${reportDir}/${gate.name}.log`, output);
  if (code === 0) {
    console.log(`${gate.name}: pass`);
  } else {
    failed += 1;
    console.log(`${gate.name}: FAIL (log: ${reportDir}/${gate.name}.log)`);
  }
}

console.log(
  failed === 0
    ? `verify: all ${gates.length} gates pass`
    : `verify: ${failed} of ${gates.length} gates failed`,
);
process.exit(failed === 0 ? 0 : 1);
