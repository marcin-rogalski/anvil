import { run } from './lib/run.mjs';

const biome = run('pnpm', ['exec', 'biome', 'lint', '.']);
if (biome !== 0) process.exit(biome);

const tokens = run('node', ['.scripts/check-token-boundary.mjs']);
if (tokens !== 0) process.exit(tokens);

process.exit(run('node', ['.scripts/check-renderer-boundary.mjs']));
