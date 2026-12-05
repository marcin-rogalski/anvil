import { existsSync, readdirSync, rmSync } from 'node:fs';

const targets = ['dist', 'out', 'reports', 'node_modules'];
for (const pkg of existsSync('packages') ? readdirSync('packages') : []) {
  targets.push(`packages/${pkg}/dist`);
}
for (const target of targets) {
  rmSync(target, { recursive: true, force: true });
}
