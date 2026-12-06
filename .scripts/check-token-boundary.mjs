import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The token boundary: components and screens name semantic roles only. A
// primitive name (--anvil-gray-900) in a component file breaks the mode
// switch, because primitives carry no role and no per-mode value.
// semantic.css is the only file allowed to name primitives.

const declare = (file) =>
  new Set([...readFileSync(file, 'utf8').matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));

const primitives = declare('packages/ui/src/tokens/primitives.css');
const semantic = declare('packages/ui/src/tokens/semantic.css');

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(css|ts|tsx)$/.test(path) ? [path] : [];
  });

const skip = new Set([
  'packages/ui/src/tokens/primitives.css',
  'packages/ui/src/tokens/semantic.css',
]);

const files = [
  ...walk('packages/ui/src').filter((f) => f.endsWith('.css')),
  ...walk('packages/ui/src').filter((f) => !f.endsWith('.css')),
  ...walk('src'),
].filter((f) => !skip.has(f));

let failed = 0;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const lines = source.split('\n');
  lines.forEach((line, index) => {
    for (const [, token] of line.matchAll(/var\((--anvil-[\w-]+)\)/g)) {
      if (semantic.has(token)) continue;
      const why = primitives.has(token) ? 'names a primitive' : 'names an undeclared token';
      console.log(`token-boundary: FAIL ${file}:${index + 1} ${why} (${token})`);
      failed += 1;
    }
  });
}

console.log(
  failed === 0
    ? `token-boundary: pass — ${files.length} files, semantic roles only`
    : `token-boundary: FAIL — ${failed} violation(s)`,
);
process.exit(failed === 0 ? 0 : 1);
