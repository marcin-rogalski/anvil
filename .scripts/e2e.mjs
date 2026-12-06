import { run } from './lib/run.mjs';

// The acceptance rule is that journeys run against the built app, not a dev
// server, so every e2e run starts from a fresh build.
const build = run('pnpm', ['exec', 'electron-vite', 'build']);
if (build !== 0) process.exit(build);

process.exit(run('pnpm', ['exec', 'playwright', 'test']));
