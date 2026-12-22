import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile } from 'node:fs/promises';

const extension = dirname(fileURLToPath(import.meta.url));
const root = resolve(extension, '../..');
const { version } = JSON.parse(await readFile(join(extension, 'package.json'), 'utf8'));
await mkdir(join(root, 'work'), { recursive: true });
const vsce = join(root, 'node_modules', '@vscode', 'vsce', 'vsce');
const child = spawn(process.execPath, [vsce, 'package', '--no-dependencies', '--out', join(root, 'work', `devforge-${version}.vsix`)], { cwd: extension, stdio: 'inherit', windowsHide: true });
const exit = await new Promise((resolveExit, reject) => { child.once('error', reject); child.once('exit', resolveExit); });
if (exit !== 0) throw new Error(`VSIX packaging failed: ${exit}`);
