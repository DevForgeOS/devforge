const assert = require('node:assert/strict');
const vscode = require('vscode');

exports.run = async () => {
  const extension = vscode.extensions.getExtension('eonsofstupid.devforge-internal');
  assert.ok(extension, 'The internal extension is installed in the isolated host');
  const api = await extension.activate();
  const diagnostics = api.diagnostics;
  assert.ok(diagnostics, 'Internal diagnostics are available');
  await diagnostics.ready;
  await api.bridge.start();
  try {
    await diagnostics.setRecording(true);
    diagnostics.record('toggle-check-on', 'test', 'recorded', Date.now());
    await diagnostics.writeQueue;
    assert.ok(diagnostics.store.recent(200).some(event => event.runId === 'toggle-check-on'));
    await diagnostics.setRecording(false);
    assert.equal(diagnostics.context.workspaceState.get('devforge.internal.recordingEnabled'), false, 'Pause preference is saved for this workspace');
    diagnostics.record('toggle-check-off', 'test', 'must not record', Date.now());
    await diagnostics.writeQueue;
    assert.equal(diagnostics.snapshot().recording, false);
    assert.ok(!diagnostics.store.recent(200).some(event => event.runId === 'toggle-check-off'));
    const paused = await fetch(api.bridge.config.url, { method: 'POST', headers: api.bridge.config.headers, body: '{}' });
    assert.equal(paused.headers.get('x-devforge-diagnostics'), null);
    await diagnostics.setRecording(true);
    assert.equal(diagnostics.context.workspaceState.get('devforge.internal.recordingEnabled'), true, 'Resume preference is saved for this workspace');
    const resumed = await fetch(api.bridge.config.url, { method: 'POST', headers: api.bridge.config.headers, body: '{}' });
    assert.equal(resumed.headers.get('x-devforge-diagnostics'), '1');
    diagnostics.record('toggle-check-resumed', 'test', 'recorded', Date.now());
    await diagnostics.writeQueue;
    assert.ok(diagnostics.store.recent(200).some(event => event.runId === 'toggle-check-resumed'));
    await Promise.all([diagnostics.setRecording(false), diagnostics.setRecording(true)]);
    assert.equal(diagnostics.context.workspaceState.get('devforge.internal.recordingEnabled'), true, 'Rapid toggles retain the last choice');
    console.log('PASS internal diagnostics: recording pauses, persists no new events, and resumes');
  } finally { api.bridge.dispose(); }
};
