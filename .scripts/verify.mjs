import { mkdirSync, writeFileSync } from 'node:fs';
import { runCaptured } from './lib/run.mjs';

const runId = new Date().toISOString().replace(/[:.]/g, '-');
const reportDir = `reports/verify/${runId}`;

const gates = [
  { name: 'typecheck', args: ['exec', 'tsc', '-b'] },
  { name: 'lint', args: ['exec', 'biome', 'lint', '.'] },
  { name: 'format-check', args: ['exec', 'biome', 'format', '.'] },
  { name: 'test', args: ['exec', 'vitest', 'run'] },
];

mkdirSync(reportDir, { recursive: true });

let failed = 0;
for (const gate of gates) {
  const { code, output } = runCaptured('pnpm', gate.args);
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
