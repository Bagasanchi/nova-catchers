import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { pack, crc32 } from '../tools/pack.mjs';

function readZip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  assert.ok(e >= 0, 'EOCD found');
  const count = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 8 ? inflateRawSync(raw) : raw;
    out.set(name, { data, crc, usize });
    p += 46 + nl + el + cl;
  }
  return out;
}

test('pack produces a valid release zip', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nova-pack-'));
  try {
    const r = pack({ outFile: join(dir, 'x.zip') });
    const zip = readZip(readFileSync(r.outFile));
    const names = [...zip.keys()];
    for (const n of ['index.html', 'style.css', 'playgama-bridge-config.json', 'src/boot.js', 'lib/phaser.min.js']) {
      assert.ok(zip.has(n), `${n} present`);
    }
    assert.ok(names.every((n) => !n.includes('\\') && !/^(tests|tools|node_modules|docs|\.superpowers|\.claude)\//.test(n)));
    for (const [n, e] of zip) {
      assert.equal(e.data.length, e.usize, n);
      assert.equal(crc32(e.data), e.crc, `${n} crc`);
    }
    assert.deepEqual(zip.get('src/boot.js').data, readFileSync('src/boot.js'));
    assert.deepEqual(zip.get('lib/phaser.min.js').data, readFileSync('lib/phaser.min.js'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
