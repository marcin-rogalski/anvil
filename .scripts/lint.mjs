import { run } from './lib/run.mjs';

const biome = run('pnpm', ['exec', 'biome', 'lint', '.']);
if (biome !== 0) process.exit(biome);

process.exit(run('node', ['.scripts/check-token-boundary.mjs']));
