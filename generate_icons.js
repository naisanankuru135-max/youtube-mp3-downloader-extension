const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// Minimal PNG generator in pure Node.js
function createPNG(size) {
  const width = size;
  const height = size;
  const buffer = Buffer.alloc(height * (1 + width * 4));

  let offset = 0;
  const radius = size * 0.45;
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < height; y++) {
    buffer[offset++] = 0; // Filter type: None
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Rounded rectangle / circle background
      // Red-to-pink gradient YouTube-like theme
      if (dist <= radius) {
        // Simple icon graphic: music note & arrow in white
        // Normalized coords 0..1
        const nx = x / size;
        const ny = y / size;

        // Background color: Vibrant Red #FF0033 to Dark Red #CC0000
        let r = 255 - Math.floor((y / size) * 50);
        let g = 20;
        let b = 50 + Math.floor((x / size) * 40);
        let a = 255;

        // Draw note or arrow shape
        // Center note stem / head
        const isNoteHead = Math.hypot(nx - 0.42, ny - 0.65) < 0.14;
        const isNoteStem = (nx >= 0.48 && nx <= 0.58 && ny >= 0.28 && ny <= 0.65);
        const isNoteFlag = (nx >= 0.58 && nx <= 0.72 && ny >= 0.28 && ny <= 0.45);
        const isArrow = (nx >= 0.35 && nx <= 0.65 && ny >= 0.72 && ny <= 0.78);

        if (isNoteHead || isNoteStem || isNoteFlag || isArrow) {
          r = 255;
          g = 255;
          b = 255;
        }

        buffer[offset++] = r;
        buffer[offset++] = g;
        buffer[offset++] = b;
        buffer[offset++] = a;
      } else {
        // Transparent outside
        buffer[offset++] = 0;
        buffer[offset++] = 0;
        buffer[offset++] = 0;
        buffer[offset++] = 0;
      }
    }
  }

  const compressed = zlib.deflateSync(buffer);

  // PNG Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR chunk
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(12 + len);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4);
    data.copy(buf, 8);
    const crc = crc32(Buffer.concat([Buffer.from(type), data]));
    buf.writeUInt32BE(crc >>> 0, 8 + len);
    return buf;
  }

  // Basic CRC32
  function crc32(buf) {
    let table = crc32.table;
    if (!table) {
      table = crc32.table = new Int32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
          c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff);
  }

  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

const iconsDir = path.join(__dirname, 'icons');
[16, 48, 128].forEach(size => {
  const png = createPNG(size);
  const filePath = path.join(iconsDir, `icon-${size}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`Generated ${filePath} (${png.length} bytes)`);
});
