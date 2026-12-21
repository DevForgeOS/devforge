const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseLesson, transition } = require('../out/lesson.js');

test('bundled lesson guides native search without treating navigation as verified work', () => {
  const lesson = parseLesson(JSON.parse(readFileSync(join(__dirname, '../templates/lessons/find-replace.v1.json'), 'utf8')));
  assert.deepEqual(transition(lesson, 0, 'action'), { index: 0, command: 'workbench.action.replaceInFiles' });
  assert.deepEqual(transition(lesson, 0, 'next'), { index: 1 });
  assert.deepEqual(transition(lesson, 1, 'action'), { index: 1 });
  assert.deepEqual(transition(lesson, 1, 'previous'), { index: 0 });
  assert.deepEqual(transition(lesson, 999, 'restart'), { index: 0 });
  assert.deepEqual(transition(lesson, 0, 'arbitraryCommand'), { index: 0 });
});

test('untrusted lessons cannot install arbitrary commands or ambiguous steps', () => {
  const data = JSON.parse(readFileSync(join(__dirname, '../templates/lessons/find-replace.v1.json'), 'utf8'));
  data.steps[0].command = 'arbitrary.command';
  assert.throws(() => parseLesson(data), /Invalid guide step/);
  delete data.steps[0].command;
  data.steps[1].id = data.steps[0].id;
  assert.throws(() => parseLesson(data), /Invalid guide step/);
});

test('extension action opens native search and rejects arbitrary webview messages', async () => {
  const Module = require('node:module');
  const original = Module._load;
  const calls = [];
  let launch, receive;
  const panel = { reveal() {}, onDidDispose() {}, webview: { html: '', onDidReceiveMessage(fn) { receive = fn; } } };
  const mock = {
    Uri: { joinPath(_root, ...parts) { return join(__dirname, '..', ...parts); } },
    ViewColumn: { Active: 1 },
    workspace: { fs: { async readFile(path) { return readFileSync(path); } } },
    window: { createWebviewPanel() { return panel; }, showErrorMessage() {}, showWarningMessage() {} },
    commands: { registerCommand(_id, handler) { launch = handler; return { dispose() {} }; }, async executeCommand(command) { calls.push(command); } }
  };
  try {
    Module._load = function (name, ...rest) { return name === 'vscode' ? mock : original.call(this, name, ...rest); };
    const { activate } = require('../out/extension.js');
    let saved = 0;
    activate({ extensionUri: {}, subscriptions: [], workspaceState: { get() { return saved; }, async update(_key, value) { saved = value; } } });
    await launch();
    assert.match(panel.webview.html, /Find text in your project/);
    await receive({ event: 'action', command: 'arbitrary.command' });
    assert.deepEqual(calls, []);
    await receive({ event: 'action' });
    assert.deepEqual(calls, ['workbench.action.replaceInFiles']);
    await receive({ event: 'next' });
    assert.equal(saved, 1);
    assert.match(panel.webview.html, /Review the matches/);
    assert.deepEqual(calls, ['workbench.action.replaceInFiles']);
  } finally { Module._load = original; }
});
