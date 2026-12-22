import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'work', 'interaction-gallery');
const zip = await readFile(join(root, 'work', 'devforge-interaction-gallery.zip'));
const expected = ['index.html', 'gallery.css', 'gallery.js', 'package.json', 'LICENSE', 'LICENSE-ZOD'];
let offset = 0;
for (const name of expected) {
  assert.equal(zip.readUInt32LE(offset), 0x04034b50, 'missing ZIP file header');
  assert.equal(zip.readUInt16LE(offset + 8), 8, 'expected deflate');
  const size = zip.readUInt32LE(offset + 18), length = zip.readUInt16LE(offset + 26), extra = zip.readUInt16LE(offset + 28);
  assert.equal(zip.subarray(offset + 30, offset + 30 + length).toString(), name);
  const start = offset + 30 + length + extra, restored = inflateRawSync(zip.subarray(start, start + size));
  assert.deepEqual(restored, await readFile(join(out, name)), `ZIP entry ${name} differs`);
  offset = start + size;
}
assert.equal(zip.readUInt32LE(offset), 0x02014b50, 'ZIP contains unexpected local file');
const html = await readFile(join(out, 'index.html'), 'utf8'), css = await readFile(join(out, 'gallery.css'), 'utf8'), js = await readFile(join(out, 'gallery.js'), 'utf8');
assert.match(html, /connect-src 'none'/);
assert.doesNotMatch(html, /(?:src|href)\s*=\s*["'](?:https?:)?\/\//i);
assert.doesNotMatch(css, /@import|url\s*\(\s*["']?(?:https?:)?\/\//i);
assert.doesNotMatch(js, /\b(?:fetch|importScripts|WebSocket|EventSource|XMLHttpRequest|sendBeacon|SharedWorker|Worker|WebTransport|RTCPeerConnection)\s*\(|\bimport\s*\(|serviceWorker/);
console.log('PASS: archive files match; static checks found no external imports, remote resources, or listed network APIs');
