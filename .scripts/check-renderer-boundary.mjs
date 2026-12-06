import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The renderer boundary (ADR-0009, src/AGENTS.md): the renderer imports the sdk and the
// ui package only — core names node drivers and would drag them into the browser bundle,
// and electron belongs to main and preload. Preload stays a transport: no core, no node
// built-ins.

const FORBIDDEN = {
  renderer: [/^@anvil\/core/, /^electron$/, /^node:/],
  preload: [/^@anvil\/core/, /^node:/],
};

const AREAS = { renderer: 'src/renderer', preload: 'src/preload' };

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(path) ? [path] : [];
  });

function importSources(source) {
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /^\s*import\s+['"]([^'"]+)['"]/gm,
  ];
  return patterns.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1]));
}

let failed = 0;
let scanned = 0;
for (const [area, dir] of Object.entries(AREAS)) {
  for (const file of walk(dir)) {
    scanned += 1;
    for (const spec of importSources(readFileSync(file, 'utf8'))) {
      const hit = FORBIDDEN[area].find((rule) => rule.test(spec));
      if (hit !== undefined) {
        console.log(`renderer-boundary: FAIL ${file} imports forbidden "${spec}"`);
        failed += 1;
      }
    }
  }
}

console.log(
  failed === 0
    ? `renderer-boundary: pass — ${scanned} files, renderer on sdk and ui only`
    : `renderer-boundary: FAIL — ${failed} violation(s)`,
);
process.exit(failed === 0 ? 0 : 1);
