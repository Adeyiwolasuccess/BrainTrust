import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(scriptDir, '..');
const distDir = resolve(desktopDir, 'dist');
const buildDir = resolve(desktopDir, 'build');

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function blendPixel(buf, idx, r, g, b, a) {
  const srcA = clamp01(a);
  if (srcA <= 0) return;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function sdRoundedRect(px, py, cx, cy, halfW, halfH, r) {
  const dx = Math.abs(px - cx) - halfW + r;
  const dy = Math.abs(py - cy) - halfH + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  const t = lenSq === 0 ? 0 : clamp01(((px - ax) * abx + (py - ay) * aby) / lenSq);
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function renderBrainTrustIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const s = size / 128;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // Deep slate rounded squircle background (#141821 -> #0d1017 subtle vertical gradient)
      const bgDist = sdRoundedRect(px, py, cx, cy, 58 * s, 58 * s, 26 * s);
      const bgAlpha = clamp01(0.5 - bgDist);
      if (bgAlpha > 0) {
        const t = py / size;
        blendPixel(rgba, idx, 22 - t * 9, 26 - t * 9, 39 - t * 13, bgAlpha);
      }

      // Outer indigo border stroke (#6366F1 @ 45%)
      const borderDist = Math.abs(sdRoundedRect(px, py, cx, cy, 54 * s, 54 * s, 22 * s));
      const borderAlpha = clamp01(2.2 * s - borderDist) * 0.5;
      blendPixel(rgba, idx, 99, 102, 241, borderAlpha);

      // Glowing indigo progress ring arc (#6366F1 -> #8B5CF6)
      const rDist = Math.hypot(px - cx, py - cy);
      const ringDist = Math.abs(rDist - 34 * s);
      const angle = Math.atan2(py - cy, px - cx); // -PI..PI
      const inGap = angle > -0.95 && angle < -0.22;
      if (!inGap) {
        const ringAlpha = clamp01(4.2 * s - ringDist);
        const gt = (px + py) / (size * 2);
        blendPixel(rgba, idx, 99 + gt * 40, 102 - gt * 10, 241 + gt * 5, ringAlpha);
      }

      // Emerald inner core circle (#10B981)
      const coreDist = rDist - 16 * s;
      const coreAlpha = clamp01(0.75 - coreDist);
      blendPixel(rgba, idx, 16, 185, 129, coreAlpha);

      // Crisp dark checkmark inside emerald core
      const seg1 = distToSegment(px, py, 57 * s, 64.5 * s, 62.5 * s, 70 * s);
      const seg2 = distToSegment(px, py, 62.5 * s, 70 * s, 72.5 * s, 58.5 * s);
      const checkDist = Math.min(seg1, seg2);
      const checkAlpha = clamp01(2.6 * s - checkDist);
      blendPixel(rgba, idx, 15, 17, 21, checkAlpha);
    }
  }

  // Build PNG scanlines (filter byte 0 per row)
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapPngAsIco(pngBuffer, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(1, 4); // image count
  header[6] = size >= 256 ? 0 : size;
  header[7] = size >= 256 ? 0 : size;
  header[8] = 0; // color palette
  header[9] = 0; // reserved
  header.writeUInt16LE(1, 10); // color planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(pngBuffer.length, 14);
  header.writeUInt32LE(22, 18); // offset
  return Buffer.concat([header, pngBuffer]);
}

mkdirSync(distDir, { recursive: true });
mkdirSync(buildDir, { recursive: true });

const icon256 = renderBrainTrustIcon(256);
const tray32 = renderBrainTrustIcon(32);
const ico = wrapPngAsIco(icon256, 256);

writeFileSync(resolve(distDir, 'icon.png'), icon256);
writeFileSync(resolve(distDir, 'tray-icon.png'), tray32);
writeFileSync(resolve(buildDir, 'icon.ico'), ico);
writeFileSync(resolve(buildDir, 'icon.png'), icon256);

console.log('[desktop-icons] Generated icon.png (256x256), tray-icon.png (32x32), and build/icon.ico');
