import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

// The design canvas ships as one self-contained HTML file, so a chat that renders
// a single page with no network can show it; 512 KB is that page's size limit.
const MAX_BYTES = 512 * 1024;
const target = resolve(process.argv[2] ?? 'reports/canvas/anvil-canvas.html');
const workspacePackages = resolve('packages');

// The workspace barrels build zod schemas at load; marking them side-effect free lets
// esbuild drop every module the canvas never reaches, zod with them.
const shakeWorkspacePackages = {
  name: 'shake-workspace-packages',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /.*/ }, async (args) => {
      if (args.pluginData === 'resolved') return undefined;
      const resolved = await pluginBuild.resolve(args.path, {
        kind: args.kind,
        importer: args.importer,
        resolveDir: args.resolveDir,
        pluginData: 'resolved',
      });
      if (resolved.errors.length > 0) return undefined;
      return resolved.path.startsWith(workspacePackages)
        ? { ...resolved, sideEffects: false }
        : resolved;
    });
  },
};

const result = await build({
  entryPoints: ['src/canvas/main.tsx'],
  bundle: true,
  minify: true,
  format: 'esm',
  jsx: 'automatic',
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
  outdir: 'canvas-out',
  write: false,
  logLevel: 'warning',
  plugins: [shakeWorkspacePackages],
});

const script = result.outputFiles.find((file) => file.path.endsWith('.js'))?.text ?? '';
const style = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text ?? '';
const packedScript = gzipSync(script, { level: 9 }).toString('base64');

// The unpacked bundle runs as an inline script, so the page needs nothing a plain
// inline script would not: no blob URLs, no eval.
const unpack = `
const bytes = Uint8Array.from(atob("${packedScript}"), (char) => char.charCodeAt(0));
const unpacked = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
const bundle = document.createElement("script");
bundle.type = "module";
bundle.textContent = await new Response(unpacked).text();
document.body.append(bundle);
`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Anvil design canvas</title>
<style>${style.replaceAll('</style', '<\\/style')}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${unpack}</script>
</body>
</html>
`;

const bytes = Buffer.byteLength(html);
if (bytes > MAX_BYTES) {
  console.error(`canvas: ${bytes} bytes is over the ${MAX_BYTES}-byte page limit`);
  process.exit(1);
}
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, html);
console.log(`canvas: ${target} (${Math.round(bytes / 1024)} KB)`);
