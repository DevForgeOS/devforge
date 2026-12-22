import * as path from 'node:path';
import { realpath } from 'node:fs/promises';
import { isPrivateWorkspacePath } from '../private-workspace.js';

type UriParts = { scheme: string; authority: string; path: string; query: string; fragment: string };

function outside(relative: string): boolean {
  return !relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
}

/** Identify the native workbench URI without losing its original scheme or authority. */
export function isRemoteWorkspaceResult(result: UriParts, root: UriParts | undefined, localWorkspaceUriPath: string): boolean {
  if (result.query || result.fragment) throw new Error('A search result is outside the project.');
  if (result.scheme === 'file' && !result.authority) {
    if (root && (root.scheme !== 'file' || root.authority || root.query || root.fragment || root.path !== localWorkspaceUriPath)) throw new Error('The workspace changed.');
    return false;
  }
  if (result.scheme !== 'vscode-remote' || !root || root.scheme !== 'vscode-remote' || !root.authority || root.authority !== result.authority || root.query || root.fragment || root.path !== localWorkspaceUriPath) throw new Error('The remote workspace changed.');
  const relative = path.posix.relative(root.path, result.path);
  if (!relative || relative === '..' || relative.startsWith('../') || path.posix.isAbsolute(relative)) throw new Error('A search result is outside the project.');
  return true;
}

/** Verify both the visible path and the resolved target stay in this workspace. */
export async function workspaceRelativeResult(base: string, workspace: string, resource: string): Promise<string> {
  const lexical = path.relative(workspace, resource);
  const target = path.relative(base, await realpath(resource));
  if (outside(lexical) || outside(target) || isPrivateWorkspacePath(lexical) || isPrivateWorkspacePath(target)) throw new Error('The search contains a private or out-of-project file. Narrow the native search and try again.');
  return lexical;
}
