import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';

const digest = value => createHash('sha256').update(value).digest('hex');

async function ensureDirectory(parent, name) {
  const directory = path.join(parent, name);
  try { await mkdir(directory, { mode: 0o700 }); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Capture directory must be a real directory');
  const resolved = await realpath(directory);
  if (path.dirname(resolved) !== parent) throw new Error('Capture directory escaped its parent');
  return resolved;
}

// This function receives an event from an integration; it does not connect one.
export async function recordPrompt(projectRoot, event) {
  if (event?.hook_event_name !== 'UserPromptSubmit') throw new Error('Invalid prompt event');
  return recordConversationEvent(projectRoot, event);
}

export async function recordConversationEvent(projectRoot, event) {
  const prompt = event?.hook_event_name === 'UserPromptSubmit';
  const stop = event?.hook_event_name === 'Stop';
  if (!event || typeof event !== 'object' || Array.isArray(event) ||
      (!prompt && !stop) ||
      typeof event.session_id !== 'string' || !event.session_id ||
      typeof event.turn_id !== 'string' || !event.turn_id ||
      (prompt && typeof event.prompt !== 'string') ||
      (stop && event.last_assistant_message !== null && typeof event.last_assistant_message !== 'string') ||
      typeof event.cwd !== 'string') {
    throw new Error('Invalid conversation event');
  }
  const root = await realpath(projectRoot);
  const cwd = await realpath(event.cwd);
  const relative = path.relative(root, cwd);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Event is outside the project');
  }
  const ai = await ensureDirectory(root, '.ai');
  const chats = await ensureDirectory(ai, 'chats');
  const session = await ensureDirectory(chats, digest(event.session_id));
  const record = { schemaVersion: 1, source: 'codex-hook', eventType: prompt ? 'user-prompt-submitted' : 'assistant-turn-stopped',
    receivedAt: new Date().toISOString(), coverage: prompt ? 'received-prompt-only' : 'last-assistant-message-only', raw: event };
  const filename = `${digest(event.turn_id)}-${randomUUID()}.json`;
  await writeFile(path.join(session, filename), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  return { status: 'recorded', coverage: record.coverage };
}
