import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The rot pattern list is policy, not style: tune it here, never in prose.
const ROT_PATTERNS = [
  { name: 'ISO date', re: /\b\d{4}-\d{2}-\d{2}\b/ },
  { name: 'semver', re: /\b\d+\.\d+\.\d+\b/ },
  { name: 'status word "currently"', re: /\bcurrently\b/i },
  { name: 'status word "now"', re: /\bnow\b/i },
  { name: 'status word "latest"', re: /\blatest\b/i },
  { name: 'TODO marker', re: /\bTODO\b/ },
  {
    name: 'numeric count',
    re: /\b\d+(\.\d+)?\s+(gates?|tests?|epics?|tasks?|packages?|files?|steps?|adapters?|ports?|extensions?|views?)\b/i,
  },
];

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'reports',
  'coverage',
  'test-results',
  'playwright-report',
]);

const agentsFiles = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (entry === 'AGENTS.md') agentsFiles.push(path);
  }
};
walk('.');

let failed = 0;
for (const file of agentsFiles.sort()) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    for (const { name, re } of ROT_PATTERNS) {
      if (re.test(line)) {
        console.log(`check-agents: FAIL ${file}:${index + 1} ${name}: ${line.trim()}`);
        failed += 1;
      }
    }
  });
}

if (failed > 0) {
  process.exit(1);
}
console.log(`check-agents: pass (${agentsFiles.length} AGENTS.md file(s), no rot-prone patterns)`);
