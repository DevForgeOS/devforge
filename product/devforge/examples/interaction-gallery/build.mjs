import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const source = dirname(fileURLToPath(import.meta.url));
const root = resolve(source, '../..');
const out = join(root, 'work', 'interaction-gallery');
await mkdir(out, { recursive: true });
const result = await build({ entryPoints: [join(source, 'gallery.ts')], outfile: join(out, 'gallery.js'), bundle: true,
  format: 'iife', platform: 'browser', target: 'es2022', metafile: true, minify: true, legalComments: 'none', write: true });
const outputs = Object.values(result.metafile.outputs);
if (outputs.some(output => output.imports.length)) throw new Error('External runtime import detected');
await Promise.all(['index.html', 'gallery.css'].map(name => copyFile(join(source, name), join(out, name))));
await copyFile(join(source, 'package-template.json'), join(out, 'package.json'));
await copyFile(join(root, 'LICENSE'), join(out, 'LICENSE'));
await copyFile(join(root, 'node_modules', 'zod', 'LICENSE'), join(out, 'LICENSE-ZOD'));
const html = await readFile(join(out, 'index.html'), 'utf8');
const css = await readFile(join(out, 'gallery.css'), 'utf8');
const js = await readFile(join(out, 'gallery.js'), 'utf8');
if (!html.includes("connect-src 'none'") || /(?:src|href)\s*=\s*["'](?:https?:)?\/\//i.test(html) || /@import|url\s*\(\s*["']?(?:https?:)?\/\//i.test(css)) throw new Error('Remote resource or missing offline policy');
if (/\b(?:fetch|importScripts|WebSocket|EventSource|XMLHttpRequest|sendBeacon|SharedWorker|Worker|WebTransport|RTCPeerConnection)\s*\(/.test(js) || /\bimport\s*\(/.test(js) || /serviceWorker/.test(js)) throw new Error('Network API, worker or dynamic import in bundle');

// A minimal, deterministic ZIP avoids a runtime archive dependency or registry call.
function crc32(bytes) { let crc = 0xffffffff; for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); } return (crc ^ 0xffffffff) >>> 0; }
const locals = [], centrals = []; let offset = 0;
for (const name of ['index.html', 'gallery.css', 'gallery.js', 'package.json', 'LICENSE', 'LICENSE-ZOD']) {
  const filename = Buffer.from(name), data = await readFile(join(out, name)), compressed = deflateRawSync(data), checksum = crc32(data);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt16LE(33, 12); local.writeUInt32LE(checksum, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(filename.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10); central.writeUInt16LE(33, 14); central.writeUInt32LE(checksum, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
  locals.push(local, filename, compressed); centrals.push(central, filename); offset += local.length + filename.length + compressed.length;
}
const directory = Buffer.concat(centrals), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(6, 8); end.writeUInt16LE(6, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
const zip = join(root, 'work', 'devforge-interaction-gallery.zip'); await writeFile(zip, Buffer.concat([...locals, directory, end]));
console.log(`Offline gallery built and checked: ${out}\nPortable archive: ${zip}`);
