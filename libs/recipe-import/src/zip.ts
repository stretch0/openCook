import { promisify } from 'node:util';
import { deflateRaw, gunzip, inflateRaw } from 'node:zlib';

/**
 * A small zip reader and writer for recipe exports, written for files people
 * upload: every size is checked before and while it is decompressed, so a
 * zip or gzip bomb stops at the limit instead of filling the memory.
 *
 * Supports stored and deflated entries, which is what every recipe app
 * writes. Encrypted, split and ZIP64 archives are refused.
 */

/** A file openCook can't read at all. */
export class ImportFileError extends Error {}

/** A file that went over a size or count limit: reading stops. */
export class ImportLimitError extends ImportFileError {}

export type ArchiveLimits = {
  /** Most entries in one zip. */
  maxEntries: number;
  /** Largest uncompressed size of one entry, in bytes. */
  maxEntryBytes: number;
  /** Largest uncompressed size of all entries together, in bytes. */
  maxTotalBytes: number;
};

export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  maxEntries: 10_000,
  maxEntryBytes: 25 * 1024 * 1024,
  maxTotalBytes: 400 * 1024 * 1024,
};

export type ZipEntry = {
  /** The entry's path inside the zip, always with forward slashes. */
  name: string;
  /** Uncompressed size, as the zip declares it (checked when read). */
  size: number;
  /** Decompresses the entry. Each call counts towards the total limit. */
  read: () => Promise<Uint8Array>;
};

const inflateRawAsync = promisify(inflateRaw);
const deflateRawAsync = promisify(deflateRaw);
const gunzipAsync = promisify(gunzip);

export function isZip(bytes: Uint8Array) {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export function isGzip(bytes: Uint8Array) {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

let crcTable: Uint32Array | undefined;

/** CRC-32 as zip uses it. (zlib.crc32 needs Node 22.2, so it's done here.) */
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * A safe relative path for an entry name, or null for one to skip:
 * directories, absolute paths, "..", drive letters and control characters.
 * Nothing is ever written to disk under these names, but refusing them
 * keeps any later use safe too.
 */
export function safeEntryName(raw: string): string | null {
  const name = raw.replace(/\\/g, '/');
  // eslint-disable-next-line no-control-regex
  if (!name || /[\u0000-\u001f]/.test(name)) return null;
  if (name.startsWith('/') || /^[a-z]:/i.test(name)) return null;
  if (name.endsWith('/')) return null;
  const parts = name.split('/');
  if (parts.some((p) => p === '..' || p === '')) return null;
  return parts.filter((p) => p !== '.').join('/') || null;
}

/** Decompresses a whole gzip file, stopping at `maxBytes`. */
export async function gunzipLimited(
  bytes: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  try {
    return new Uint8Array(
      await gunzipAsync(bytes, { maxOutputLength: maxBytes }),
    );
  } catch (e) {
    throw tooLargeOr(e, 'A compressed file is damaged.');
  }
}

function tooLargeOr(e: unknown, message: string) {
  if ((e as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
    return new ImportLimitError(
      'A file inside is too large once uncompressed.',
    );
  }
  return new ImportFileError(message);
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/**
 * Lists a zip's files from its central directory. Entry sizes are checked
 * against the limits here, before anything is decompressed, and again while
 * decompressing, in case the declared sizes are lies.
 */
export function readZip(
  bytes: Uint8Array,
  limits: ArchiveLimits = DEFAULT_ARCHIVE_LIMITS,
): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);

  // The end of central directory record is in the last 64 KB + 22 bytes.
  let eocd = -1;
  for (
    let i = bytes.length - 22;
    i >= Math.max(0, bytes.length - 22 - 0xffff);
    i--
  ) {
    if (u32(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ImportFileError('That zip file is damaged.');
  const count = u16(eocd + 10);
  const cdSize = u32(eocd + 12);
  const cdOffset = u32(eocd + 16);
  if (u16(eocd + 4) !== 0 || u16(eocd + 6) !== 0 || u16(eocd + 8) !== count) {
    throw new ImportFileError('Split zip files are not supported.');
  }
  if (count === 0xffff || cdOffset === 0xffffffff) {
    throw new ImportLimitError('That zip file is too large (ZIP64).');
  }
  if (count > limits.maxEntries) {
    throw new ImportLimitError(
      `That zip has too many files (${limits.maxEntries} at most).`,
    );
  }
  if (cdOffset + cdSize > eocd) {
    throw new ImportFileError('That zip file is damaged.');
  }

  const entries: ZipEntry[] = [];
  const seen = new Set<string>();
  let declaredTotal = 0;
  let readTotal = 0;
  let at = cdOffset;
  for (let n = 0; n < count; n++) {
    if (at + 46 > eocd || u32(at) !== CENTRAL) {
      throw new ImportFileError('That zip file is damaged.');
    }
    const flags = u16(at + 8);
    const method = u16(at + 10);
    const crc = u32(at + 16);
    const compressedSize = u32(at + 20);
    const size = u32(at + 24);
    const nameLength = u16(at + 28);
    const extraLength = u16(at + 30);
    const commentLength = u16(at + 32);
    const localOffset = u32(at + 42);
    const nameBytes = bytes.subarray(at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;
    if (at > eocd) throw new ImportFileError('That zip file is damaged.');

    const name = safeEntryName(new TextDecoder().decode(nameBytes));
    if (!name || name.startsWith('__MACOSX/') || seen.has(name)) continue;
    seen.add(name);
    if (flags & 0x1) {
      throw new ImportFileError('Encrypted zip files are not supported.');
    }
    if (method !== 0 && method !== 8) {
      throw new ImportFileError(
        'That zip uses a compression openCook can’t read.',
      );
    }
    if (size > limits.maxEntryBytes) {
      throw new ImportLimitError(
        'A file inside is too large once uncompressed.',
      );
    }
    declaredTotal += size;
    if (declaredTotal > limits.maxTotalBytes) {
      throw new ImportLimitError('That zip is too large once uncompressed.');
    }

    entries.push({
      name,
      size,
      read: async () => {
        if (localOffset + 30 > bytes.length || u32(localOffset) !== LOCAL) {
          throw new ImportFileError('That zip file is damaged.');
        }
        const start =
          localOffset + 30 + u16(localOffset + 26) + u16(localOffset + 28);
        const end = start + compressedSize;
        if (end > bytes.length) {
          throw new ImportFileError('That zip file is damaged.');
        }
        const raw = bytes.subarray(start, end);
        let data: Uint8Array;
        if (method === 0) {
          data = raw;
        } else {
          try {
            // Never more than the entry says it holds.
            data = new Uint8Array(
              await inflateRawAsync(raw, {
                maxOutputLength: Math.max(size, 1),
              }),
            );
          } catch (e) {
            throw tooLargeOr(e, 'That zip file is damaged.');
          }
        }
        if (data.length !== size || crc32(data) !== crc) {
          throw new ImportFileError('That zip file is damaged.');
        }
        readTotal += data.length;
        if (readTotal > limits.maxTotalBytes) {
          throw new ImportLimitError(
            'That zip is too large once uncompressed.',
          );
        }
        return data;
      },
    });
  }
  return entries;
}

/** Writes a zip. JSON and text are deflated; photos are stored as they are. */
export async function writeZip(
  files: { name: string; data: Uint8Array; compress?: boolean }[],
  now = new Date(),
): Promise<Uint8Array> {
  const time =
    (now.getUTCHours() << 11) |
    (now.getUTCMinutes() << 5) |
    Math.floor(now.getUTCSeconds() / 2);
  const date =
    ((Math.max(now.getUTCFullYear(), 1980) - 1980) << 9) |
    ((now.getUTCMonth() + 1) << 5) |
    now.getUTCDate();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const compress = file.compress ?? true;
    const body = compress
      ? new Uint8Array(await deflateRawAsync(file.data))
      : file.data;
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, LOCAL, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // names are UTF-8
    local.setUint16(8, compress ? 8 : 0, true);
    local.setUint16(10, time, true);
    local.setUint16(12, date, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, CENTRAL, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(8, 0x0800, true);
    header.setUint16(10, compress ? 8 : 0, true);
    header.setUint16(12, time, true);
    header.setUint16(14, date, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, body.length, true);
    header.setUint32(24, file.data.length, true);
    header.setUint16(28, name.length, true);
    header.setUint32(42, offset, true);
    chunks.push(new Uint8Array(local.buffer), name, body);
    central.push(new Uint8Array(header.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, EOCD, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return concat([...chunks, ...central, new Uint8Array(end.buffer)]);
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
