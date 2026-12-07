// The packaged app puts the sdk under node_modules, where Node refuses to type-strip
// TypeScript; the extension loader's import hook needs a JS module to resolve to. This
// step bundles the sdk for that hook; dev keeps resolving the TypeScript source.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const outDir = 'out/sdk-runtime';
mkdirSync(outDir, { recursive: true });
await build({
  entryPoints: ['packages/sdk/src/index.ts'],
  outfile: `${outDir}/index.mjs`,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  external: ['zod'],
});
const sdk = JSON.parse(readFileSync('packages/sdk/package.json', 'utf8'));
writeFileSync(
  `${outDir}/package.json`,
  `${JSON.stringify(
    {
      name: sdk.name,
      version: sdk.version,
      type: 'module',
      exports: { '.': { default: './index.mjs' } },
    },
    null,
    2,
  )}\n`,
);
console.log(`wrote ${outDir}/index.mjs`);
