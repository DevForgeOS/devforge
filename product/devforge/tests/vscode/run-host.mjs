// Run against an already installed VS Code, using isolated test profiles.
// This does not download or install an editor or touch the user's profile.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const projectWork = join(root, 'work');
await mkdir(projectWork, { recursive: true });
const testRoot = await mkdtemp(join(projectWork, 'vscode-host-test-'));
const workspace = join(testRoot, 'workspace');
await mkdir(workspace);
await writeFile(join(workspace, 'plan.md'), '# Test plan\n\nOriginal content.\n');
const executable = process.env.DEVFORGE_VSCODE_EXECUTABLE || (process.platform === 'win32' ? 'C:\\Program Files\\Microsoft VS Code\\Code.exe' : 'code');
const extension = process.env.DEVFORGE_TEST_EXTENSION || join(root, 'apps', 'vscode-extension');
const devRoot = process.env.DEVFORGE_VSCODE_DEV_ROOT;
const args = [...(devRoot ? [devRoot] : []), workspace, '--new-window', '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust',
  `--user-data-dir=${join(testRoot, 'user-data')}`, `--extensions-dir=${join(testRoot, 'extensions')}`,
  `--extensionDevelopmentPath=${extension}`,
  `--extensionTestsPath=${process.env.DEVFORGE_TEST_SUITE || join(root, 'tests', 'vscode', 'suite.cjs')}`];
console.log(`Running installed VS Code with isolated profile ${testRoot}`);
async function run(testArgs) {
  const proc = spawn(executable, testArgs, { env: { ...process.env, DEVFORGE_TEST_WORKSPACE: workspace, ...(devRoot ? { VSCODE_DEV: '1', NODE_ENV: 'development' } : {}) }, stdio: 'inherit', windowsHide: true });
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; proc.kill(); }, 120000);
  const exit = await new Promise((resolveExit, reject) => { proc.once('error', reject); proc.once('exit', resolveExit); });
  clearTimeout(timer);
  if (timedOut) throw new Error('VS Code integration test timed out');
  if (exit !== 0) throw new Error(`VS Code integration tests exited with ${exit}`);
}
await run(args);
if (process.env.DEVFORGE_TEST_PROCESS_RESTART === '1') {
  const restoreArgs = args.map(arg => arg.startsWith('--extensionTestsPath=') ? `--extensionTestsPath=${join(root, 'tests', 'vscode', 'restore.cjs')}` : arg);
  await run(restoreArgs);
}
