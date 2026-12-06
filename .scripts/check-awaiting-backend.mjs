import { existsSync, readdirSync } from 'node:fs';
import { runCaptured } from './lib/run.mjs';

const dir = 'tests/e2e/awaiting-backend';
const specFiles = existsSync(dir)
  ? readdirSync(dir).filter((file) => file.endsWith('.spec.ts'))
  : [];

if (specFiles.length === 0) {
  console.log('awaiting-backend: no specs yet; convention armed');
  process.exit(0);
}

const config = `${dir}/playwright.config.ts`;
const { output } = runCaptured('pnpm', [
  'exec',
  'playwright',
  'test',
  '--config',
  config,
  '--reporter=json',
]);

let report;
try {
  report = JSON.parse(output);
} catch {
  console.log('awaiting-backend: FAIL (playwright produced no JSON report)');
  process.exit(1);
}

const specs = [];
const filesWithSpecs = new Set();
for (const fileSuite of report.suites ?? []) {
  let count = 0;
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      specs.push(spec);
      count += 1;
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  walk(fileSuite);
  if (count > 0) filesWithSpecs.add(fileSuite.file ?? fileSuite.title);
}

const failures = [];
for (const file of specFiles) {
  if (![...filesWithSpecs].some((seen) => seen.endsWith(file))) {
    failures.push(`${file}: no tests collected; an empty spec cannot fail honestly`);
  }
}
for (const error of report.errors ?? []) {
  failures.push(`playwright error: ${error.message ?? JSON.stringify(error)}`);
}
for (const spec of specs) {
  for (const testCase of spec.tests ?? []) {
    const status = testCase.results?.at(-1)?.status;
    if (status === 'passed' || status === 'skipped') {
      failures.push(
        `"${spec.title}" is ${status} in awaiting-backend; move the spec out ` +
          `when the feature is built, otherwise it is green by accident`,
      );
    }
  }
}

if (failures.length > 0) {
  for (const failure of failures) console.log(`awaiting-backend: FAIL ${failure}`);
  process.exit(1);
}

console.log(`awaiting-backend: pass (${specs.length} spec(s), all red as expected)`);
