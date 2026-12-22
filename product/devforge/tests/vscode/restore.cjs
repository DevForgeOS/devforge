// Second launch with the same isolated profile, after an explicit pairing.
const assert = require('node:assert/strict');
const vscode = require('vscode');
const fs = require('node:fs/promises');
const path = require('node:path');

exports.run = async function run() {
  const api = await vscode.extensions.getExtension('eonsofstupid.devforge').activate();
  console.log(`Restore state: marker=${!!api.context.globalState.get('devforge.autoStartPairedBridge')}; key-present=${!!(await api.context.secrets.get('devforge.localPairingKey'))}; trusted=${vscode.workspace.isTrusted}`);
  for (let attempt = 0; !api.bridge.stats().running && attempt < 200; attempt++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(api.bridge.stats().running, true, 'Previously paired bridge restores after VS Code restarts');
  const config = await api.pairedRelayConfig();
  const entries = await fs.readdir(config.env.DEVFORGE_DISCOVERY_DIR);
  assert.ok(entries.some(name => /^[a-f0-9-]{36}\.json$/.test(name)), 'Restored host publishes a project-bound announcement');
  await api.stopPairedBridge();
  assert.equal(api.bridge.stats().running, false);
  console.log('PASS: Previously paired bridge restored in a restarted VS Code profile');
};
