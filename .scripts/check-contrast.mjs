import { readFileSync } from 'node:fs';

// WCAG 2.2 AA for normal text.
const MIN_RATIO = 4.5;

const file = 'packages/ui/src/tokens.css';
const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const declarations = new Map();
for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const key = selector.trim();
  const props = declarations.get(key) ?? {};
  for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) {
    props[name] = value.trim();
  }
  declarations.set(key, props);
}

const resolve = (name, scope, depth = 0) => {
  if (depth > 10) throw new Error(`too many var() hops resolving ${name}`);
  const value = declarations.get(scope)?.[name] ?? declarations.get(':root')?.[name];
  if (value === undefined) throw new Error(`unknown token ${name} in scope ${scope}`);
  const hop = value.match(/^var\((--[\w-]+)\)$/);
  return hop ? resolve(hop[1], scope, depth + 1) : value;
};

const toRgb = (hex) => {
  const match = hex.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
  if (!match) return null;
  const full = match[1].length === 3 ? match[1].replace(/./g, (c) => c + c) : match[1];
  return [0, 2, 4].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
};

const luminance = (rgb) => {
  const channels = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
};

const contrastRatio = (fg, bg) => {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
};

const modes = [...declarations.entries()].filter(
  ([, props]) => props['--anvil-fg'] && props['--anvil-bg'],
);

if (modes.length === 0) {
  console.log('contrast: FAIL no semantic --anvil-fg/--anvil-bg pair found in tokens.css');
  process.exit(1);
}

let failed = 0;
for (const [mode, props] of modes) {
  const fg = toRgb(resolve('--anvil-fg', mode));
  const bg = toRgb(resolve('--anvil-bg', mode));
  if (!fg || !bg) {
    console.log(`contrast: FAIL mode ${mode} has a non-hex fg or bg token`);
    failed += 1;
    continue;
  }
  const ratio = contrastRatio(fg, bg);
  const pass = ratio >= MIN_RATIO;
  if (!pass) failed += 1;
  console.log(
    `contrast: ${pass ? 'pass' : 'FAIL'} ${mode} fg ${props['--anvil-fg']} on ${props['--anvil-bg']} = ${ratio.toFixed(2)}:1 (min ${MIN_RATIO}:1)`,
  );
}

process.exit(failed === 0 ? 0 : 1);
