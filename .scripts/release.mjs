// The release: build the dmg, run the smoke gate against it, tag the version. Pushing the
// tag is a separate, explicit act — the checklist in .specs/workflow.md says so.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const build = spawnSync('pnpm', ['build:app'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);
const smoke = spawnSync('node', ['.scripts/smoke-release.mjs'], { stdio: 'inherit' });
if (smoke.status !== 0) process.exit(smoke.status ?? 1);
const tag = spawnSync('git', ['tag', `v${version}`], { stdio: 'inherit' });
if (tag.status !== 0) process.exit(tag.status ?? 1);
console.log(`released v${version}: release/Anvil-${version}-arm64.dmg`);
