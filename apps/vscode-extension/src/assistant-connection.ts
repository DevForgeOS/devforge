import * as os from 'node:os';
import * as path from 'node:path';
import { lstat, mkdir, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// Windows ignores POSIX creation modes. Secure a newly created directory before
// writing a credential; never change permissions on a pre-existing directory.
async function secureWindowsDirectory(directory: string, created: boolean): Promise<void> {
  const script = `
$ErrorActionPreference = 'Stop'
$p = $env:DEVFORGE_CONNECTION_DIRECTORY
$dir = [System.IO.DirectoryInfo]::new($p)
$acl = $dir.GetAccessControl()
$me = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
$allowed = @($me.Value, 'S-1-5-18', 'S-1-5-32-544')
if ($env:DEVFORGE_DIRECTORY_CREATED -eq '1') {
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($rule in @($acl.Access)) { [void]$acl.RemoveAccessRuleSpecific($rule) }
  foreach ($sid in $allowed) {
    $identity = [System.Security.Principal.SecurityIdentifier]::new($sid)
    $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit, ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
  }
  $dir.SetAccessControl($acl)
  $acl = $dir.GetAccessControl()
}
if (-not $acl.AreAccessRulesProtected) { throw 'Connection directory inherits permissions.' }
foreach ($rule in $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])) {
  if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin $allowed) { throw 'Connection directory grants access to another account.' }
}
`;
  await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
    env: { ...process.env, DEVFORGE_CONNECTION_DIRECTORY: directory, DEVFORGE_DIRECTORY_CREATED: created ? '1' : '0' }, windowsHide: true,
  });
}

/** Provision a client connection without replacing a different pairing. */
export async function provisionAssistantConnection(relay: { command?: string; env: Record<string, string> }, workspace: string, home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), options: { onlyExisting?: boolean; allowEditorChange?: boolean } = {}): Promise<void> {
  if (!path.isAbsolute(home)) throw new Error('Codex home must be an absolute path.');
  if (!path.isAbsolute(workspace)) throw new Error('The selected project must be an absolute path.');
  const project = await realpath(workspace);
  const directory = path.join(home, 'devforge');
  const target = path.join(directory, 'connection.json');
  if (options.onlyExisting) {
    try { await lstat(target); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  }
  await mkdir(home, { recursive: true, mode: 0o700 });
  let created = false;
  try { await mkdir(directory, { mode: 0o700 }); created = true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('The DevForge connection directory must be a normal directory.');
  if (process.platform === 'win32') await secureWindowsDirectory(directory, created);
  if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) throw new Error('The DevForge connection directory is accessible to other users.');
  const { DEVFORGE_DISCOVERY_FILE: file, DEVFORGE_DISCOVERY_DIR: registry, DEVFORGE_PAIRING_KEY: key } = relay.env;
  if (!file || !registry || !key || !path.isAbsolute(file) || !path.isAbsolute(registry) || !/^[a-f0-9]{64}$/.test(key)) throw new Error('The local pairing is invalid.');
  const editor = relay.command && path.isAbsolute(relay.command) ? await realpath(relay.command) : undefined;
  try {
    if (options.onlyExisting) throw Object.assign(new Error('Existing pairing'), { code: 'EEXIST' });
    await writeFile(target, JSON.stringify({ version: 1, file, directory: registry, key, workspace: project, ...(editor ? { editor } : {}) }) + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      const existing = await lstat(target);
      if (!existing.isFile() || existing.isSymbolicLink() || existing.size > 8192 || (process.platform !== 'win32' && (existing.mode & 0o077) !== 0)) throw new Error('The existing DevForge connection is not a private regular file.');
      let value: { version?: number; file?: string; directory?: string; key?: string; workspace?: string; editor?: string };
      const original = await readFile(target, 'utf8');
      try { value = JSON.parse(original); } catch { throw new Error('The existing DevForge connection is invalid. It was not replaced.'); }
      if (value.version === 1 && value.file === file && value.directory === registry && value.key === key && value.workspace === project) {
        if (!editor || value.editor === editor) return;
        if (value.editor && (!options.allowEditorChange || options.onlyExisting)) throw new Error('A different editor is already paired. It was not replaced.');
        const temp = path.join(directory, `connection-${randomUUID()}.tmp`);
        try {
          await writeFile(temp, JSON.stringify({ ...value, editor }) + '\n', { flag: 'wx', mode: 0o600 });
          if (await readFile(target, 'utf8') !== original) throw new Error('The assistant connection changed while updating.');
          await rename(temp, target);
        } finally { await unlink(temp).catch(() => {}); }
        return;
      }
      throw new Error('A different DevForge assistant connection already exists. It was not replaced.');
    }
    throw error;
  }
}
