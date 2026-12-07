// The menu-bar icons the tray shows: idle, active (a run), pending (an approval waiting).
// Monochrome alpha so macOS tints them for light and dark menu bars; 44 px is 22 pt at 2x.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SIZE = 44;
const SUPERSAMPLE = 4;

const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

const side = (a, b, x, y) => (x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0]);

const triangle = (a, b, c) => (x, y) => {
  const d1 = side(a, b, x, y);
  const d2 = side(b, c, x, y);
  const d3 = side(c, a, x, y);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
};

const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

// The anvil silhouette shared by all three states: horned slab, waist, base.
const ANVIL = [
  rect(6, 12, 34, 20),
  triangle([34, 12], [40, 16], [34, 20]),
  rect(16, 20, 28, 30),
  rect(10, 30, 34, 36),
];

const STATES = {
  idle: ANVIL,
  active: [...ANVIL, rect(0, 12, 4, 14), rect(0, 17, 4, 19), rect(0, 22, 4, 24)],
  pending: [...ANVIL, circle(37, 6, 4.5)],
};

function alphaPixels(state) {
  const row = Buffer.alloc(SIZE * SIZE * 4);
  for (let py = 0; py < SIZE; py += 1) {
    for (let px = 0; px < SIZE; px += 1) {
      let hits = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy += 1) {
        for (let sx = 0; sx < SUPERSAMPLE; sx += 1) {
          const x = (px * SUPERSAMPLE + sx + 0.5) / SUPERSAMPLE;
          const y = (py * SUPERSAMPLE + sy + 0.5) / SUPERSAMPLE;
          if (STATES[state].some((inside) => inside(x, y))) hits += 1;
        }
      }
      const at = (py * SIZE + px) * 4;
      row[at + 3] = Math.round((hits / (SUPERSAMPLE * SUPERSAMPLE)) * 255);
    }
  }
  return row;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function png(state) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = 1 + SIZE * 4;
  const raw = Buffer.alloc(SIZE * stride);
  const alpha = alphaPixels(state);
  for (let y = 0; y < SIZE; y += 1) {
    alpha.copy(raw, y * stride + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('build/tray', { recursive: true });
for (const state of Object.keys(STATES)) {
  writeFileSync(`build/tray/${state}.png`, png(state));
  console.log(`wrote build/tray/${state}.png`);
}
