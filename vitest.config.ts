import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Vitest 5 checks this only at the root when projects are defined.
    passWithNoTests: true,
    // Coverage is root-only in vitest 5; scoped to core until other packages earn it.
    // Thresholds scaffold at zero; raise as packages/core tests land (epic 02 policy).
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**'],
      reporter: ['text'],
      thresholds: { lines: 0, functions: 0, branches: 0, statements: 0 },
    },
    projects: [
      {
        test: {
          name: 'core',
          root: 'packages/core',
          environment: 'node',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
        },
      },
      {
        test: {
          name: 'sdk',
          root: 'packages/sdk',
          environment: 'jsdom',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
        },
      },
      {
        test: {
          name: 'ui',
          root: 'packages/ui',
          environment: 'jsdom',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
          // Absolute: vitest resolves setupFiles against the project root,
          // knip against this file — an absolute path satisfies both.
          setupFiles: [fileURLToPath(new URL('./packages/ui/src/test-setup.ts', import.meta.url))],
        },
      },
      {
        test: {
          name: 'app',
          root: '.',
          environment: 'node',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
        },
      },
      {
        test: {
          name: 'extensions',
          root: '.',
          environment: 'node',
          include: ['extensions/*/src/**/*.test.ts', 'extensions/*/src/**/*.test.tsx'],
        },
      },
      {
        test: {
          name: 'scripts',
          root: '.',
          environment: 'node',
          include: ['.scripts/**/*.test.mjs'],
        },
      },
    ],
  },
});
