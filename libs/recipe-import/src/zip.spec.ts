import { gzipSync } from 'node:zlib';
import {
  ImportFileError,
  ImportLimitError,
  crc32,
  gunzipLimited,
  readZip,
  safeEntryName,
  writeZip,
} from './zip.js';

const text = (s: string) => new TextEncoder().encode(s);
const limits = { maxEntries: 10, maxEntryBytes: 1000, maxTotalBytes: 2500 };

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926);
  });
});

describe('safeEntryName', () => {
  it.each([
    ['recipes/a.json', 'recipes/a.json'],
    ['./images/x.webp', 'images/x.webp'],
    ['images\\x.webp', 'images/x.webp'],
    ['../etc/passwd', null],
    ['a/../../b', null],
    ['/etc/passwd', null],
    ['C:/Windows/x', null],
    ['folder/', null],
    ['a//b', null],
    ['bad\u0000name', null],
  ])('%j → %j', (name, expected) => {
    expect(safeEntryName(name)).toBe(expected);
  });
});

describe('zip', () => {
  it('reads back what it writes, compressed or stored', async () => {
    const zip = await writeZip([
      { name: 'opencook.json', data: text('{"a":1}'.repeat(50)) },
      { name: 'images/ü.webp', data: text('photo'), compress: false },
    ]);
    const entries = readZip(zip, limits);
    expect(entries.map((e) => e.name)).toEqual([
      'opencook.json',
      'images/ü.webp',
    ]);
    expect(new TextDecoder().decode(await entries[1].read())).toBe('photo');
    expect((await entries[0].read()).length).toBe(350);
  });

  it('skips entries with unsafe paths', async () => {
    const zip = await writeZip([
      { name: '../escape.json', data: text('x') },
      { name: '/abs.json', data: text('x') },
      { name: 'ok.json', data: text('x') },
    ]);
    expect(readZip(zip, limits).map((e) => e.name)).toEqual(['ok.json']);
  });

  it('refuses too many entries before reading any', async () => {
    const zip = await writeZip(
      Array.from({ length: 11 }, (_, i) => ({
        name: `${i}.json`,
        data: text('x'),
      })),
    );
    expect(() => readZip(zip, limits)).toThrow(ImportLimitError);
  });

  it('refuses an entry that declares too much', async () => {
    const zip = await writeZip([
      { name: 'big.json', data: new Uint8Array(1001) },
    ]);
    expect(() => readZip(zip, limits)).toThrow(/too large/);
  });

  it('refuses entries that add up to too much', async () => {
    const zip = await writeZip(
      [1, 2, 3].map((i) => ({ name: `${i}.json`, data: new Uint8Array(900) })),
    );
    expect(() => readZip(zip, limits)).toThrow(/too large once uncompressed/);
  });

  it('stops a bomb that lies about its size', async () => {
    const zip = await writeZip([
      { name: 'bomb.json', data: new Uint8Array(100_000) },
    ]);
    // Rewrite the declared size in the central directory to look small.
    const view = new DataView(zip.buffer);
    const cd = view.getUint32(zip.length - 6, true);
    view.setUint32(cd + 24, 10, true);
    const [entry] = readZip(zip, limits);
    expect(entry.size).toBe(10);
    await expect(entry.read()).rejects.toThrow(ImportLimitError);
  });

  it('notices damaged data', async () => {
    const zip = await writeZip([
      { name: 'a.json', data: text('hello'), compress: false },
    ]);
    zip[30 + 'a.json'.length] = 'j'.charCodeAt(0);
    await expect(readZip(zip, limits)[0].read()).rejects.toThrow(/damaged/);
    expect(() => readZip(text('not a zip at all'), limits)).toThrow(
      ImportFileError,
    );
  });
});

describe('gunzipLimited', () => {
  it('stops at the limit', async () => {
    const bomb = gzipSync(new Uint8Array(5_000_000));
    expect(bomb.length).toBeLessThan(10_000);
    await expect(gunzipLimited(bomb, 1_000_000)).rejects.toThrow(
      ImportLimitError,
    );
    expect((await gunzipLimited(gzipSync(text('hi')), 10)).length).toBe(2);
  });
});
