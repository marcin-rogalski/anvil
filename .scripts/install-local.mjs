// Copies the built app into /Applications for manual use. The smoke gate runs against the
// build directory, so this is a convenience and never a gate.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';

const source = 'release/mac-arm64/Anvil.app';
if (!existsSync(source)) {
  const build = spawnSync('pnpm', ['build:app:dir'], { stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
rmSync('/Applications/Anvil.app', { recursive: true, force: true });
cpSync(source, '/Applications/Anvil.app', { recursive: true });
console.log('installed /Applications/Anvil.app');
