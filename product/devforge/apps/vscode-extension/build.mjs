import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const extension = dirname(fileURLToPath(import.meta.url));
const root = resolve(extension, '../..');
const internal = process.env.DEVFORGE_INTERNAL_BUILD === '1';
const dist = join(extension, internal ? 'dist-internal' : 'dist');
await mkdir(dist, { recursive: true });
const run = async (command, args) => {
  const process = spawn(command, args, { cwd: extension, stdio: 'inherit', windowsHide: true });
  const exit = await new Promise((resolveExit, reject) => { process.once('error', reject); process.once('exit', resolveExit); });
  if (exit !== 0) throw new Error(`${command} failed: ${exit}`);
};
await run(process.execPath, [join(extension, 'build-webview.mjs')]);
await build({ entryPoints: [join(extension, 'src/extension.ts')], outfile: join(dist, 'extension.cjs'),
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', external: ['vscode'], legalComments: 'none',
  define: { DEVFORGE_INTERNAL: String(internal) }, minifySyntax: true });
const bundle = await readFile(join(dist, 'extension.cjs'), 'utf8');
for (const marker of ['Developer dashboard', 'Refresh measurements', 'devforge.internal.toggleDiagnostics']) {
  if (bundle.includes(marker) !== internal) throw new Error(`Internal diagnostics build boundary failed for ${marker}`);
}
await copyFile(join(extension, 'src/stdio-proxy.cjs'), join(dist, 'stdio-proxy.cjs'));
await copyFile(join(extension, 'src/bridge-discovery.cjs'), join(dist, 'bridge-discovery.cjs'));
await copyFile(join(extension, 'src/relay-launcher.cjs'), join(dist, 'relay-launcher.cjs'));
for (const file of ['native-review.js', 'native-review.css']) await copyFile(join(extension, 'webview', file), join(dist, file));
await mkdir(join(dist, 'standalone'), { recursive: true });
for (const file of ['index.html', 'app.js', 'app.css', 'replace-view.js', 'document-model.js', 'document-view.js']) await copyFile(join(root, 'apps', 'standalone-ui', file), join(dist, 'standalone', file));
await copyFile(join(root, 'LICENSE'), join(extension, 'LICENSE'));
const files = [
  ['Svelte', 'node_modules/svelte/LICENSE.md'], ['Zod', 'node_modules/zod/LICENSE'],
  ['MCP SDK', 'node_modules/@modelcontextprotocol/sdk/LICENSE'], ['Hono', 'node_modules/hono/LICENSE'],
  ['Hono Node server', 'node_modules/@hono/node-server/LICENSE'], ['Ajv', 'node_modules/ajv/LICENSE'],
  ['Ajv Formats', 'node_modules/ajv-formats/LICENSE'], ['content-type', 'node_modules/content-type/LICENSE'],
  ['fast-deep-equal', 'node_modules/fast-deep-equal/LICENSE'], ['fast-uri', 'node_modules/fast-uri/LICENSE'],
  ['json-schema-traverse', 'node_modules/json-schema-traverse/LICENSE'], ['zod-to-json-schema', 'node_modules/zod-to-json-schema/LICENSE']
];
let notices = 'DevForge includes the following third-party components.\n\n';
for (const [name, file] of files) notices += `${name}\n${await readFile(join(root, file), 'utf8')}\n\n`;
await writeFile(join(extension, 'THIRD_PARTY_NOTICES'), notices);
console.log('Built bundled VS Code extension assets.');
