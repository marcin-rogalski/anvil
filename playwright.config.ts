import { defineConfig } from '@playwright/test';

// Every launch passes process.env on, so a test run never takes the screen or the focus;
// set it to 0 to watch one.
process.env.ANVIL_OFFSCREEN_WINDOWS ??= '1';

export default defineConfig({
  testDir: 'tests/e2e',
  // Specs for not-yet-built behavior live there and must fail; a dedicated gate
  // (.scripts/check-awaiting-backend.mjs) runs them, the main suite ignores them.
  testIgnore: '**/awaiting-backend/**',
});
