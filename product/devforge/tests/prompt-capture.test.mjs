import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, mkdir, readdir, readFile, realpath, rm, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { recordPrompt, recordConversationEvent } from '../.ai/capture/record-prompt.mjs';

test('preserves each received prompt and prevents paths escaping the project', async t => {
  const temporaryRoot = await realpath(os.tmpdir());
  const project = await mkdtemp(path.join(temporaryRoot, 'devforge-capture-'));
  t.after(async () => {
    const target = await realpath(project);
    assert.ok(path.relative(temporaryRoot, target).startsWith('devforge-capture-'));
    await rm(target, { recursive: true, force: true });
  });
  const subdir = path.join(project, 'src');
  await mkdir(subdir);
  const event = { hook_event_name: 'UserPromptSubmit', session_id: '../session', turn_id: '../turn',
    cwd: subdir, prompt: 'Original wording\nwith a second line', additional: { preserved: true } };
  assert.deepEqual(await recordPrompt(project, event), { status: 'recorded', coverage: 'received-prompt-only' });
  await recordPrompt(project, event);
  const chats = path.join(project, '.ai', 'chats');
  const sessions = await readdir(chats);
  assert.equal(sessions.length, 1);
  assert.match(sessions[0], /^[a-f0-9]{64}$/);
  const files = await readdir(path.join(chats, sessions[0]));
  assert.equal(files.length, 2);
  const saved = JSON.parse(await readFile(path.join(chats, sessions[0], files[0]), 'utf8'));
  assert.deepEqual(saved.raw, event);
  await assert.rejects(recordPrompt(project, { ...event, cwd: temporaryRoot }), /outside the project/);
  await assert.rejects(recordPrompt(project, { ...event, prompt: null }), /Invalid conversation event/);
  const stop = { hook_event_name: 'Stop', session_id: event.session_id, turn_id: event.turn_id,
    cwd: project, last_assistant_message: 'The final answer', stop_hook_active: false };
  assert.equal((await recordConversationEvent(project, stop)).coverage, 'last-assistant-message-only');
  const allFiles = await readdir(path.join(chats, sessions[0]));
  const records = await Promise.all(allFiles.map(async name => JSON.parse(await readFile(path.join(chats, sessions[0], name), 'utf8'))));
  assert.deepEqual(records.find(record => record.eventType === 'assistant-turn-stopped').raw, stop);
  await assert.rejects(recordConversationEvent(project, { ...stop, hook_event_name: 'Other' }), /Invalid conversation event/);
});

test('hook receives stdin, saves both event types, stays silent and reports errors', async t => {
  const temporaryRoot = await realpath(os.tmpdir());
  const project = await mkdtemp(path.join(temporaryRoot, 'devforge-capture-'));
  t.after(async () => {
    const target = await realpath(project);
    assert.ok(path.relative(temporaryRoot, target).startsWith('devforge-capture-'));
    await rm(target, { recursive: true, force: true });
  });
  const capture = path.join(project, '.ai', 'capture');
  const nested = path.join(project, 'nested');
  await mkdir(capture, { recursive: true });
  await mkdir(nested);
  for (const file of ['record-prompt.mjs', 'codex-hook.mjs']) {
    await copyFile(fileURLToPath(new URL(`../.ai/capture/${file}`, import.meta.url)), path.join(capture, file));
  }
  const hook = path.join(capture, 'codex-hook.mjs');
  assert.equal(spawnSync('git', ['init', '-q', project]).status, 0);
  const config = JSON.parse(await readFile(new URL('../.codex/hooks.json', import.meta.url), 'utf8'));
  const definition = config.hooks.UserPromptSubmit[0].hooks[0];
  const command = process.platform === 'win32' ? definition.commandWindows : definition.command;
  const registered = spawnSync(command, { cwd: nested, shell: true, input: JSON.stringify({
    session_id: 'registered', turn_id: 'turn', cwd: nested, hook_event_name: 'UserPromptSubmit', prompt: 'hook configuration test'
  }), encoding: 'utf8' });
  assert.equal(registered.status, 0, registered.stderr);
  assert.equal(registered.stdout, '');
  const run = event => spawnSync(process.execPath, [hook], { cwd: nested, input: JSON.stringify(event), encoding: 'utf8' });
  const common = { session_id: 'session', turn_id: 'turn', cwd: nested };
  const user = run({ ...common, hook_event_name: 'UserPromptSubmit', prompt: 'A private question' });
  assert.equal(user.status, 0); assert.equal(user.stdout, ''); assert.equal(user.stderr, '');
  const assistant = run({ ...common, hook_event_name: 'Stop', last_assistant_message: 'An answer' });
  assert.equal(assistant.status, 0); assert.equal(assistant.stdout, '{}\n'); assert.equal(assistant.stderr, '');
  const bad = run({ ...common, cwd: temporaryRoot, hook_event_name: 'UserPromptSubmit', prompt: 'do not leak' });
  assert.notEqual(bad.status, 0); assert.doesNotMatch(bad.stderr, /do not leak/);
  const sessions = await readdir(path.join(project, '.ai', 'chats'));
  const sizes = await Promise.all(sessions.map(async session => (await readdir(path.join(project, '.ai', 'chats', session))).length));
  assert.deepEqual(sizes.sort(), [1, 2]);
});

test('refuses a linked capture directory', async t => {
  if (process.platform === 'win32') return t.skip('creating directory links requires Windows privileges');
  const temporaryRoot = await realpath(os.tmpdir());
  const project = await mkdtemp(path.join(temporaryRoot, 'devforge-capture-'));
  t.after(async () => {
    const target = await realpath(project);
    assert.ok(path.relative(temporaryRoot, target).startsWith('devforge-capture-'));
    await rm(target, { recursive: true, force: true });
  });
  await symlink(temporaryRoot, path.join(project, '.ai'), 'dir');
  await assert.rejects(recordPrompt(project, { hook_event_name: 'UserPromptSubmit', session_id: 's',
    turn_id: 't', cwd: project, prompt: 'hello' }), /real directory/);
});
