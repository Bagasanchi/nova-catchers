// Builds dist/nova-catchers.zip (index.html at the zip root) using only Node built-ins.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REQUIRED_AUDIO_FILES } from '../src/audio/manifest.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const INCLUDE = ['index.html', 'style.css', 'playgama-bridge-config.json', 'lib', 'src'];
const PLACEHOLDER = 'REPLACE_WITH_SAAS_PUBLIC_TOKEN';
const AUDIO_DIR = 'audio';
const AUDIO_FILE = /\.(mp3|ogg)$/i; // only audio goes into the zip (no README etc.)

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function collect(root, rel, out) {
  const abs = join(root, rel);
  if (statSync(abs).isDirectory()) {
    for (const name of readdirSync(abs).sort()) collect(root, `${rel}/${name}`, out);
  } else {
    out.push(rel);
  }
}

export function buildZip(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  // Fixed DOS timestamp (2026-01-01 00:00) keeps output reproducible.
  const time = 0;
  const date = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const comp = deflateRawSync(data, { level: 9 });
    const useDeflate = comp.length < data.length;
    const body = useDeflate ? comp : data;
    const method = useDeflate ? 8 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt16LE(method, 8); lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10); ch.writeUInt16LE(time, 12);
    ch.writeUInt16LE(date, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

export function pack({ root = ROOT, outFile = join(root, 'dist', 'nova-catchers.zip') } = {}) {
  const files = [];
  for (const item of INCLUDE) collect(root, item, files);
  const audioAbs = join(root, AUDIO_DIR);
  const audio = existsSync(audioAbs) && statSync(audioAbs).isDirectory()
    ? readdirSync(audioAbs).filter((n) => AUDIO_FILE.test(n) && statSync(join(audioAbs, n)).isFile()).sort()
    : [];
  files.push(...audio.map((n) => `${AUDIO_DIR}/${n}`));
  const missingAudio = REQUIRED_AUDIO_FILES.filter((f) => !audio.includes(f));
  const entries = files.map((name) => ({ name, data: readFileSync(join(root, name)) }));
  const zip = buildZip(entries);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, zip);
  let tokenPlaceholder = false;
  try {
    const cfg = JSON.parse(readFileSync(join(root, 'playgama-bridge-config.json'), 'utf8'));
    tokenPlaceholder = cfg.saas?.publicToken === PLACEHOLDER;
  } catch { /* config unreadable: nothing to warn about */ }
  return { outFile, files, size: zip.length, tokenPlaceholder, missingAudio };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = pack();
  for (const f of r.files) console.log(f);
  console.log(`\n${r.files.length} files, ${(r.size / 1024).toFixed(1)} KiB -> ${r.outFile}`);
  if (r.missingAudio.length) {
    console.warn(`
WARNING: ${r.missingAudio.length} required audio file(s) missing from audio/ (the game stays silent for them):
         ${r.missingAudio.join(', ')}
         See audio/README.md. Add them and re-run \`npm run pack\` before uploading.`);
  }
  if (r.tokenPlaceholder) {
    console.warn(`\nWARNING: saas.publicToken in playgama-bridge-config.json is still the placeholder (${PLACEHOLDER}).\n         Set the real SaaS public token and re-run \`npm run pack\` before uploading.`);
  }
}
