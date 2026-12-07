import { readFileSync } from 'node:fs';

// WCAG 2.2 AA: text pairs need 4.5:1, non-text pairs (field borders, focus
// indicators, accent identity) need 3:1.
const TEXT_MIN = 4.5;
const NONTEXT_MIN = 3;

// Every semantic pair a component puts text or meaning on. Adding a colour
// role used for text or a component boundary means adding it here.
const PAIRS = [
  { name: 'text on window', fg: '--anvil-fg', bg: '--anvil-bg', min: TEXT_MIN },
  { name: 'muted text on window', fg: '--anvil-fg-muted', bg: '--anvil-bg', min: TEXT_MIN },
  { name: 'text on panel', fg: '--anvil-fg', bg: '--anvil-panel', min: TEXT_MIN },
  { name: 'muted text on panel', fg: '--anvil-fg-muted', bg: '--anvil-panel', min: TEXT_MIN },
  { name: 'text in field', fg: '--anvil-fg', bg: '--anvil-field', min: TEXT_MIN },
  { name: 'muted text in field', fg: '--anvil-fg-muted', bg: '--anvil-field', min: TEXT_MIN },
  { name: 'label on accent', fg: '--anvil-accent-fg', bg: '--anvil-accent', min: TEXT_MIN },
  { name: 'danger text on window', fg: '--anvil-danger', bg: '--anvil-bg', min: TEXT_MIN },
  { name: 'success text on window', fg: '--anvil-success', bg: '--anvil-bg', min: TEXT_MIN },
  {
    name: 'field border on window',
    fg: '--anvil-border-strong',
    bg: '--anvil-bg',
    min: NONTEXT_MIN,
  },
  { name: 'focus ring on window', fg: '--anvil-focus', bg: '--anvil-bg', min: NONTEXT_MIN },
  { name: 'accent on window', fg: '--anvil-accent', bg: '--anvil-bg', min: NONTEXT_MIN },
  { name: 'text on chrome', fg: '--anvil-fg', bg: '--anvil-chrome', min: TEXT_MIN },
  { name: 'muted text on chrome', fg: '--anvil-fg-muted', bg: '--anvil-chrome', min: TEXT_MIN },
  { name: 'text on raised', fg: '--anvil-fg', bg: '--anvil-raised', min: TEXT_MIN },
  { name: 'muted text on raised', fg: '--anvil-fg-muted', bg: '--anvil-raised', min: TEXT_MIN },
  { name: 'text on selected', fg: '--anvil-fg', bg: '--anvil-selected', min: TEXT_MIN },
  {
    name: 'muted text on selected',
    fg: '--anvil-fg-muted',
    bg: '--anvil-selected',
    min: TEXT_MIN,
  },
  {
    name: 'unselected tab on the pill',
    fg: '--anvil-fg-muted',
    bg: '--anvil-segment-track',
    min: TEXT_MIN,
  },
  {
    name: 'selected tab label',
    fg: '--anvil-segment-thumb-fg',
    bg: '--anvil-segment-thumb',
    min: TEXT_MIN,
  },
  {
    name: 'label on attention',
    fg: '--anvil-attention-fg',
    bg: '--anvil-attention',
    min: TEXT_MIN,
  },
  {
    name: 'attention text on chrome',
    fg: '--anvil-attention',
    bg: '--anvil-chrome',
    min: TEXT_MIN,
  },
  { name: 'danger text on raised', fg: '--anvil-danger', bg: '--anvil-raised', min: TEXT_MIN },
  { name: 'danger text on chrome', fg: '--anvil-danger', bg: '--anvil-chrome', min: TEXT_MIN },
  { name: 'accent text on window', fg: '--anvil-accent', bg: '--anvil-bg', min: TEXT_MIN },
  {
    name: 'field border in field',
    fg: '--anvil-border-strong',
    bg: '--anvil-field',
    min: NONTEXT_MIN,
  },
  {
    name: 'selected tab edge on the pill',
    fg: '--anvil-segment-thumb-border',
    bg: '--anvil-segment-track',
    min: NONTEXT_MIN,
  },
  { name: 'focus ring on chrome', fg: '--anvil-focus', bg: '--anvil-chrome', min: NONTEXT_MIN },
  { name: 'focus ring on raised', fg: '--anvil-focus', bg: '--anvil-raised', min: NONTEXT_MIN },
  {
    name: 'success dot on chrome',
    fg: '--anvil-success',
    bg: '--anvil-chrome',
    min: NONTEXT_MIN,
  },
];

// Semantic roles hop to primitives, so the resolver sees both layers.
const files = ['packages/ui/src/tokens/primitives.css', 'packages/ui/src/tokens/semantic.css'];

const declarations = new Map();
for (const file of files) {
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const key = selector.trim();
    const props = declarations.get(key) ?? {};
    for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) {
      props[name] = value.trim();
    }
    declarations.set(key, props);
  }
}

const rootScope = [...declarations.keys()].find((key) => key.startsWith(':root'));

const resolve = (name, scope, depth = 0) => {
  if (depth > 10) throw new Error(`too many var() hops resolving ${name}`);
  const value =
    declarations.get(scope)?.[name] ??
    (scope === rootScope ? undefined : declarations.get(rootScope)?.[name]);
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

const modeName = (scope) => {
  const match = scope.match(/high-contrast|dark|light/);
  return match ? match[0] : scope;
};

const modes = [...declarations.entries()].filter(
  ([, props]) => props['--anvil-fg'] && props['--anvil-bg'],
);

if (modes.length === 0) {
  console.log('contrast: FAIL no semantic --anvil-fg/--anvil-bg pair found in semantic.css');
  process.exit(1);
}

let failed = 0;
for (const [mode] of modes) {
  for (const pair of PAIRS) {
    let fgRaw;
    let bgRaw;
    try {
      fgRaw = resolve(pair.fg, mode);
      bgRaw = resolve(pair.bg, mode);
    } catch (error) {
      console.log(`contrast: FAIL ${modeName(mode)} ${pair.name}: ${error.message}`);
      failed += 1;
      continue;
    }
    const fg = toRgb(fgRaw);
    const bg = toRgb(bgRaw);
    if (!fg || !bg) {
      console.log(
        `contrast: FAIL ${modeName(mode)} ${pair.name}: non-hex token (${fgRaw} / ${bgRaw})`,
      );
      failed += 1;
      continue;
    }
    const ratio = contrastRatio(fg, bg);
    const pass = ratio >= pair.min;
    if (!pass) failed += 1;
    console.log(
      `contrast: ${pass ? 'pass' : 'FAIL'} ${modeName(mode)} ${pair.name} = ${ratio.toFixed(2)}:1 (min ${pair.min}:1)`,
    );
  }
}

console.log(
  failed === 0
    ? `contrast: pass — ${modes.length} modes × ${PAIRS.length} pairs`
    : `contrast: FAIL — ${failed} pair(s) below threshold`,
);
process.exit(failed === 0 ? 0 : 1);
