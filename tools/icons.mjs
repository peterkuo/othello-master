// Deep emerald felt & metallic gold Othello Master emblem icon (distinct from lightweight Othello).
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

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n / 2;
  const cy = n / 2;
  const rGoldOuter = n * 0.42;
  const rInner = n * 0.37;
  const borderPad = n * 0.055;
  const borderThick = n * 0.022;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);

      // Deep emerald 2x2 Othello felt quadrant tone
      let color = ((x >= cx) !== (y >= cy)) ? 0x1b4232 : 0x163629;

      // Subtle gold outer frame
      const inOuterX = x >= borderPad && x <= n - borderPad;
      const inOuterY = y >= borderPad && y <= n - borderPad;
      const onFrameX = (x >= borderPad && x <= borderPad + borderThick) || (x >= n - borderPad - borderThick && x <= n - borderPad);
      const onFrameY = (y >= borderPad && y <= borderPad + borderThick) || (y >= n - borderPad - borderThick && y <= n - borderPad);
      if ((onFrameX && inOuterY) || (onFrameY && inOuterX)) {
        color = 0xc29a3b;
      }

      if (dist <= rGoldOuter) {
        // Metallic gold outer ring
        color = dy < 0 ? 0xe8c96f : 0xc39a38;
        if (dist <= rInner) {
          // Deep emerald inner field with two contrasting Othello discs (black & pearl white) + gold crown dot
          color = 0x1d4b37;
          const dBlack = Math.hypot(dx + n * 0.105, dy + n * 0.085);
          const dWhite = Math.hypot(dx - n * 0.105, dy - n * 0.085);
          const discR = n * 0.145;
          if (dBlack <= discR) {
            color = dBlack < discR * 0.84 ? 0x161b18 : 0x38423c;
          }
          if (dWhite <= discR) {
            color = dWhite < discR * 0.84 ? 0xf5f1e6 : 0xcfc8b4;
          }
        }
      }
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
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
