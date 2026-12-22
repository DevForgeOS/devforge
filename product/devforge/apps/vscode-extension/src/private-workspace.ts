import * as path from 'node:path';

const PRIVATE_AREAS = new Set(['chats', 'sessions', 'experiments', 'runs']);

/** Compare a workspace-relative path, including a separately resolved target. */
export function isPrivateWorkspacePath(relativePath: string): boolean {
  const normalized = relativePath.split(path.sep).join('/');
  const parts = (process.platform === 'win32' ? normalized.toLowerCase() : normalized).split('/');
  return parts[0] === '.ai' && PRIVATE_AREAS.has(parts[1]);
}
