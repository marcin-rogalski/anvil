import { defineConfig } from '@playwright/test';

// The root config ignores this directory; the awaiting-backend gate runs it
// through this config instead.
export default defineConfig({ testDir: '.' });
