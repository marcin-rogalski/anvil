import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Workspace packages export TypeScript source and must be bundled, not left external:
// Node cannot load .ts at runtime. Every other dependency stays external and resolves
// from node_modules.
const bundleWorkspacePackages = {
  build: { externalizeDeps: { exclude: ['@anvil/core', '@anvil/sdk'] } },
};

export default defineConfig({
  main: bundleWorkspacePackages,
  preload: bundleWorkspacePackages,
  renderer: {
    plugins: [react()],
  },
});
