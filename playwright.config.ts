import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  // Specs for not-yet-built behavior live there and must fail; a dedicated gate
  // (.scripts/check-awaiting-backend.mjs) runs them, the main suite ignores them.
  testIgnore: '**/awaiting-backend/**',
});
