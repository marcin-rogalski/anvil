import { run } from './lib/run.mjs';

process.exit(run('pnpm', ['exec', 'biome', 'format', '--write', '.']));
