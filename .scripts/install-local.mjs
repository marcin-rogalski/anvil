// Copies the built app into /Applications for manual use; ditto keeps the bundle's framework
// symlinks relative, which cpSync would resolve into absolute paths back into the build tree.
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';

const source = 'release/mac-arm64/Anvil.app';
const destination = '/Applications/Anvil.app';
if (!existsSync(source)) {
  const build = spawnSync('pnpm', ['build:app:dir'], { stdio: 'inherit' });
  if (build.status !== 0) process.exit(build.status ?? 1);
}
rmSync(destination, { recursive: true, force: true });
const copy = spawnSync('ditto', [source, destination], { stdio: 'inherit' });
if (copy.status !== 0) process.exit(copy.status ?? 1);
console.log(`installed ${destination}`);
