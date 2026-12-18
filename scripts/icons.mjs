import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
fs.mkdirSync(OUT, { recursive: true });

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}

function png(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const mix = (a, b, f) => a + (b - a) * f;

function sample(x, y, size) {
  const c = size / 2;
  const corner = size * 0.235;
  const dx = Math.abs(x - c) - (size / 2 - corner);
  const dy = Math.abs(y - c) - (size / 2 - corner);
  if (Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) > corner) return [0, 0, 0, 0];

  const t = (x + y) / (2 * size);
  let r = mix(12, 6, t);
  let g = mix(48, 22, t);
  let b = mix(40, 18, t);

  // fluted ribs
  const period = Math.max(6, size / 18);
  const phase = x % period;
  if (phase < period * 0.16) {
    r += 24;
    g += 32;
    b += 28;
  } else if (phase > period * 0.72) {
    r += 3;
    g += 3;
    b += 2;
  }

  // jade ring
  const dist = Math.hypot(x - c, y - c);
  const outer = size * 0.305;
  const inner = size * 0.252;
  if (dist < outer && dist > inner) {
    const f = (dist - inner) / (outer - inner);
    r = mix(126, 44, f);
    g = mix(242, 176, f);
    b = mix(188, 136, f);
  }

  // spark
  if (Math.abs(x - c) + Math.abs(y - c) < size * 0.118) {
    r = 236;
    g = 252;
    b = 245;
  }

  // soft top-left light
  const hl = Math.max(0, 1 - Math.hypot(x - size * 0.3, y - size * 0.24) / (size * 0.55));
  r += hl * 12;
  g += hl * 16;
  b += hl * 14;

  return [Math.min(255, r), Math.min(255, g), Math.min(255, b), 1];
}

function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const s = sample(x + (sx + 0.5) / ss, y + (sy + 0.5) / ss, size);
          r += s[0];
          g += s[1];
          b += s[2];
          a += s[3];
        }
      }
      const n = ss * ss;
      const i = (y * size + x) * 4;
      const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
      buf[i] = clamp(r / n);
      buf[i + 1] = clamp(g / n);
      buf[i + 2] = clamp(b / n);
      buf[i + 3] = clamp((a / n) * 255);
    }
  }
  return png(size, size, buf);
}

for (const size of [32, 180, 192, 512]) {
  const file = path.join(OUT, `icon-${size}.png`);
  fs.writeFileSync(file, render(size));
  console.log(`wrote ${path.relative(process.cwd(), file)} (${size}×${size})`);
}

// favicon.ico at the site root: classic browsers ask for it by name. One
// 32×32 entry, PNG-compressed inside the ICO container (supported everywhere).
function ico(pngBuf, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = size >= 256 ? 0 : size;
  entry[1] = size >= 256 ? 0 : size;
  entry[2] = 0;
  entry[3] = 0;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, pngBuf]);
}

const icoFile = path.resolve(OUT, '..', 'favicon.ico');
fs.writeFileSync(icoFile, ico(render(32), 32));
console.log(`wrote ${path.relative(process.cwd(), icoFile)} (32×32)`);
