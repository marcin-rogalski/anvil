// The menu-bar icons the tray shows: idle, active (a run), pending (an approval waiting).
// Monochrome alpha so macOS tints them for light and dark menu bars; 44 px is 22 pt at 2x.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SIZE = 44;
const SUPERSAMPLE = 4;

const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;

const circle = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

// The anvil silhouette shared by all three states: the dock mark's outline, sampled
// into a polygon and scaled to the menu bar, so the two never disagree about the shape.
const SCALE = SIZE / 1024;
const cubic = (p0, c1, c2, p1, steps) => {
  const pts = [];
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p1[0],
      u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p1[1],
    ]);
  }
  return pts;
};
const BODY = [
  [350, 320],
  [860, 320],
  ...cubic([860, 320], [895, 320], [905, 345], [890, 370], 8),
  ...cubic([890, 370], [860, 422], [750, 442], [668, 468], 8),
  ...cubic([668, 468], [636, 488], [618, 522], [622, 562], 8),
  ...cubic([622, 562], [626, 602], [648, 628], [676, 640], 8),
  ...cubic([676, 640], [696, 650], [706, 670], [706, 692], 6),
  ...cubic([706, 692], [706, 702], [700, 708], [690, 708], 6),
  [600, 708],
  ...cubic([600, 708], [576, 708], [566, 680], [552, 662], 6),
  ...cubic([552, 662], [536, 642], [488, 642], [472, 662], 6),
  ...cubic([472, 662], [458, 680], [448, 708], [424, 708], 6),
  [334, 708],
  ...cubic([334, 708], [324, 708], [318, 702], [318, 692], 6),
  ...cubic([318, 692], [318, 670], [328, 650], [348, 640], 6),
  ...cubic([348, 640], [376, 628], [398, 602], [402, 562], 8),
  ...cubic([402, 562], [406, 522], [388, 488], [350, 468], 8),
];
const HORN = [
  [350, 340],
  [180, 340],
  ...cubic([180, 340], [150, 340], [138, 362], [140, 388], 6),
  ...cubic([140, 388], [142, 416], [162, 436], [194, 446], 6),
  ...cubic([194, 446], [246, 462], [300, 468], [350, 468], 8),
];
// The two parts stay separate polygons: one merged ring would join them with a
// segment the dock mark does not have.
const scale = (poly) => poly.map(([x, y]) => [x * SCALE, y * SCALE]);
const ANVIL_POLYS = [scale(BODY), scale(HORN)];

const insidePolygon = (x, y, poly) => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

const ANVIL = [(x, y) => ANVIL_POLYS.some((poly) => insidePolygon(x, y, poly))];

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
