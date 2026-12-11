/**
 * Zero-dependency PKZIP reader/writer for Resonance Soundboard offline LXC portability.
 * Supports STORE (method 0) and DEFLATE (method 8 via CompressionStream/DecompressionStream).
 */
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8');

// Precomputed IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1f) << 11) |
                  ((date.getMinutes() & 0x3f) << 5) |
                  ((date.getSeconds() >> 1) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) |
                  (((date.getMonth() + 1) & 0x0f) << 5) |
                  (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

export function sanitizeZipPath(name) {
  const parts = String(name || '')
    .replace(/\\/g, '/')
    .split('/')
    .map(s => s.trim())
    .filter(s => s && s !== '.' && s !== '..');
  return parts.join('/');
}

async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const buf = await new Response(cs.readable).arrayBuffer();
    return new Uint8Array(buf);
  } catch (err) {
    return null;
  }
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser DecompressionStream is required to read compressed ZIP entries.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

export async function createZip(entries, onProgress) {
  const { dosTime, dosDate } = toDosDateTime();
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  const total = entries.length;

  for (let i = 0; i < total; i++) {
    const entry = entries[i];
    const safeName = sanitizeZipPath(entry.name);
    if (!safeName) continue;

    const nameBytes = textEncoder.encode(safeName);
    const rawBytes = typeof entry.data === 'string'
      ? textEncoder.encode(entry.data)
      : (entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data));

    const crc = crc32(rawBytes);
    let method = 0;
    let payload = rawBytes;

    if (entry.compress && rawBytes.length > 64) {
      const deflated = await deflateRaw(rawBytes);
      if (deflated && deflated.length < rawBytes.length) {
        method = 8;
        payload = deflated;
      }
    }

    // Local File Header (30 bytes + filename)
    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    const localHeaderBytes = new Uint8Array(localHeader);
    localChunks.push(localHeaderBytes, payload);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralChunks.push(new Uint8Array(centralHeader));
    offset += localHeaderBytes.length + payload.length;

    if (typeof onProgress === 'function') {
      onProgress(i + 1, total, safeName);
    }
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  // End of Central Directory (22 bytes)
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, centralChunks.length, true);
  ev.setUint16(10, centralChunks.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralOffset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localChunks, ...centralChunks, new Uint8Array(eocd)], {
    type: 'application/zip'
  });
}

export async function parseZip(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocdOffset = -1;
  const minSearch = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minSearch; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Not a valid ZIP archive (missing End of Central Directory).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= bytes.length) {
    throw new Error('Corrupt ZIP archive (central directory out of bounds).');
  }

  const files = new Map();
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory entry.');
    }

    const method = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const rawName = textDecoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/')) continue;
    const safeName = sanitizeZipPath(rawName);
    if (!safeName) continue;

    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid local header for ZIP entry "${safeName}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) {
      throw new Error(`Truncated data for ZIP entry "${safeName}".`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    let outBytes;
    if (method === 0) {
      outBytes = new Uint8Array(compressedSlice);
    } else if (method === 8) {
      outBytes = await inflateRaw(compressedSlice);
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for "${safeName}".`);
    }

    files.set(safeName, outBytes);
  }

  return files;
}

window.ResonanceZip = {
  createZip,
  parseZip,
  sanitizeZipPath
};
