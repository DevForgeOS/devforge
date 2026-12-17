import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const extension = dirname(fileURLToPath(import.meta.url));
const root = resolve(extension, '../..');
const work = join(root, 'work');
await mkdir(work, { recursive: true });
const run = async (script, args, options) => {
  const child = spawn(process.execPath, [script, ...args], { stdio: 'inherit', windowsHide: true, ...options });
  const code = await new Promise((resolveExit, reject) => { child.once('error', reject); child.once('exit', resolveExit); });
  if (code !== 0) throw new Error(`Internal package command failed: ${code}`);
};
await run(join(extension, 'build.mjs'), [], { cwd: extension, env: { ...process.env, DEVFORGE_INTERNAL_BUILD: '1' } });
const stage = await mkdtemp(join(work, 'internal-package-'));
const manifest = JSON.parse(await readFile(join(extension, 'package.json'), 'utf8'));
manifest.name = 'devforge-internal';
manifest.displayName = 'DevForge Internal';
manifest.description = 'Internal DevForge build with workflow diagnostics.';
manifest.contributes.commands.push({ command: 'devforge.internal.openWorkflows', title: 'DevForge Internal: Open Workflow Diagnostics' });
manifest.contributes.commands.push({ command: 'devforge.internal.toggleDiagnostics', title: 'DevForge Internal: Toggle Workflow Diagnostics' });
manifest.contributes.commands.push({ command: 'devforge.internal.replayPreview', title: 'DevForge Internal: Replay Preview Guidance' });
manifest.contributes.configuration ??= { title: 'DevForge', properties: {} };
manifest.contributes.configuration.properties['devforge.internal.openDiagnosticsOnStartup'] = {
  type: 'boolean', default: false, scope: 'window',
  description: 'Open the internal DevForge measurements window when a project opens.'
};
manifest.activationEvents.push('onCommand:devforge.internal.openWorkflows');
manifest.activationEvents.push('onCommand:devforge.internal.toggleDiagnostics');
manifest.activationEvents.push('onCommand:devforge.internal.replayPreview');
await writeFile(join(stage, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
for (const file of ['README.md', 'LICENSE', 'THIRD_PARTY_NOTICES']) await cp(join(extension, file), join(stage, file));
await cp(join(extension, 'dist-internal'), join(stage, 'dist'), { recursive: true });
await run(join(root, 'node_modules', '@vscode', 'vsce', 'vsce'), ['package', '--no-dependencies', '--out', join(work, `devforge-internal-${manifest.version}.vsix`)], { cwd: stage });
