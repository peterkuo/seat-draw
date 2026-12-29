// Classroom podium + 2x3 desk grid icon for Seat Draw.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inRoundedRect(px, py, x0, y0, x1, y1, r) {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const cx = Math.max(x0 + r, Math.min(x1 - r, px));
  const cy = Math.max(y0 + r, Math.min(y1 - r, py));
  return Math.hypot(px - cx, py - cy) <= r;
}

const BG = 0x2f4d43;
const CARD = 0xfaf6eb;
const PODIUM = 0xd9c298;
const PIN_DESK = 0xe9cf9c;
const DESK_BORDER = 0xb8b2a2;

const desks = [
  [0.16, 0.35, 0.36, 0.54, false],
  [0.40, 0.35, 0.60, 0.54, true],
  [0.64, 0.35, 0.84, 0.54, false],
  [0.16, 0.60, 0.36, 0.79, false],
  [0.40, 0.60, 0.60, 0.79, false],
  [0.64, 0.60, 0.84, 0.79, false]
];

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = (x + 0.5) / n;
      const py = (y + 0.5) / n;
      let col = BG;

      if (inRoundedRect(px, py, 0.28, 0.17, 0.72, 0.27, 0.03)) {
        col = PODIUM;
      } else {
        for (const [x0, y0, x1, y1, hi] of desks) {
          if (inRoundedRect(px, py, x0, y0, x1, y1, 0.035)) {
            col = py > y1 - 0.024 ? DESK_BORDER : (hi ? PIN_DESK : CARD);
            break;
          }
        }
      }

      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
