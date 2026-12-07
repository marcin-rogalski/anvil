// The packaged sdk lands outside the asar, where Node refuses to type-strip TypeScript and
// no ancestor offers a resolvable zod: the bundle inlines it. Dev resolves the TS source.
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
