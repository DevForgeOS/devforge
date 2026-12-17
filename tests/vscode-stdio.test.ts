import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { McpBridge, type BridgeHost } from '../apps/vscode-extension/src/mcp-bridge.js';
import { provisionAssistantConnection } from '../apps/vscode-extension/src/assistant-connection.js';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, writeFile, rm, mkdir, copyFile, appendFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const discovery = createRequire(import.meta.url)(resolve('apps/vscode-extension/src/bridge-discovery.cjs'));
const relayInstaller = createRequire(import.meta.url)(resolve('apps/vscode-extension/src/relay-install.cjs'));

test('packaged stdio relay lets an MCP client discover and invoke the local IDE bridge', async () => {
  let shown = 0;
  const events: Array<{ id: string; phase: string; outcome: string; elapsedMs?: number }> = [];
  const host = {
    async openExperience() { shown++; },
    async openDeveloperDiagnostics() { return { status: 'shown' }; },
    developerMeasurements() { return { status: 'ok', bridgeRunning: true, completedRequests: 7, latestResult: null }; },
    internalDiagnosticsEnabled() { return true; },
    async developerDiagnosticEvents(limit: number, offset: number) { return { status: 'ok', historyState: 'available', events: events.slice().reverse().slice(offset, offset + limit) }; },
    recordBridgeEvent(id: string, phase: string, outcome: string, _started: number, elapsedMs?: number) { events.push({ id, phase, outcome, elapsedMs }); }
  } as unknown as BridgeHost;
  const bridge = new McpBridge(host);
  await bridge.start();
  const config = bridge.config;
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value;
  Object.assign(env, { DEVFORGE_MCP_URL: config.url, DEVFORGE_MCP_TOKEN: config.headers.Authorization.slice(7) });
  const client = new Client({ name: 'stdio-test', version: '1' });
  const transport = new StdioClientTransport({ command: process.execPath, args: [resolve('apps/vscode-extension/src/stdio-proxy.cjs')], env, stderr: 'pipe' });
  try {
    await client.connect(transport);
    const tools = (await client.listTools()).tools;
    assert.ok(tools.some(tool => tool.name === 'ide_show'));
    const measurements = tools.find(tool => tool.name === 'ide_developer_measurements');
    assert.ok(measurements);
    const uri = (measurements._meta?.ui as { resourceUri?: string } | undefined)?.resourceUri;
    assert.equal(uri, 'ui://devforge/measurements-v1.html');
    const resource = await client.readResource({ uri });
    assert.equal(resource.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok('text' in resource.contents[0]);
    assert.match(resource.contents[0].text, /Refresh measurements/);
    const snapshot = await client.callTool({ name: 'ide_developer_measurements', arguments: {} });
    assert.equal((snapshot.structuredContent as { completedRequests: number }).completedRequests, 7);
    const response = await client.callTool({ name: 'ide_show', arguments: {} });
    assert.equal((response.structuredContent as { status: string }).status, 'shown');
    assert.equal(shown, 1);
    for (let attempt = 0; attempt < 100 && !events.some(event => event.phase === 'Relay: ide_show'); attempt++) await new Promise(resolve => setTimeout(resolve, 20));
    const relay = events.find(event => event.phase === 'Relay: ide_show');
    assert.ok(relay, 'the relay recorded its measured round trip');
    assert.equal(relay.outcome, 'http_response');
    assert.ok(events.some(event => event.id === relay.id && event.phase === 'MCP result: ide_show' && event.outcome === 'shown'));
    assert.ok(events.some(event => event.id === relay.id && event.phase === 'Relay payload: ide_show' && event.outcome.endsWith('; full response')));
    const history = await client.callTool({ name: 'ide_developer_diagnostic_events', arguments: { limit: 20, offset: 0 } });
    const historyEvents = (history.structuredContent as { events: typeof events }).events;
    assert.ok(historyEvents.some(event => event.id === relay.id && event.phase === 'Relay: ide_show'), 'assistant can read correlated diagnostic history');
    const replay = await fetch(config.url.replace(/\/mcp$/, '/internal/relay-metrics'), { method: 'POST', headers: { Authorization: config.headers.Authorization, 'Content-Type': 'application/json' }, body: JSON.stringify({ version: 1, traceId: relay.id, tool: 'ide_show', outcome: 'http_response', elapsedMs: 1, requestBytes: 1 }) });
    assert.equal(replay.status, 409, 'a measurement cannot be replayed');
  } finally { await client.close(); bridge.dispose(); }
});

test('paired relay can launch the same project again after the editor closes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devforge-relaunch-'));
  const project = join(dir, 'project'), registry = join(dir, 'registry'), announcement = join(registry, `${randomUUID()}.json`);
  const key = randomBytes(32).toString('hex');
  const bridge = new McpBridge({ async openExperience() {} } as unknown as BridgeHost);
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined) env[name] = value;
  let client: Client | undefined;
  try {
    await mkdir(project); await mkdir(registry); await bridge.start();
    const config = { ...bridge.config, workspace: project };
    const discoveryPath = resolve('apps/vscode-extension/src/bridge-discovery.cjs');
    const script = `const d=require(${JSON.stringify(discoveryPath)}); d.publish(${JSON.stringify(announcement)},${JSON.stringify(key)},${JSON.stringify(config)}).then(()=>process.exit(0)).catch(()=>process.exit(1));`;
    await writeFile(join(project, 'index.js'), script);
    Object.assign(env, { DEVFORGE_DISCOVERY_DIR: registry, DEVFORGE_PAIRING_KEY: key, DEVFORGE_EDITOR_EXECUTABLE: process.execPath });
    client = new Client({ name: 'relaunch-test', version: '1' });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve('apps/vscode-extension/src/stdio-proxy.cjs')], cwd: project, env, stderr: 'pipe' }));
    assert.equal(((await client.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown');
    await rm(announcement);
    assert.equal(((await client.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown', 'the same relay can launch again');
  } finally { await client?.close(); bridge.dispose(); await rm(dir, { recursive: true, force: true }); }
});

test('existing paired client configuration survives a relay upgrade', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devforge-upgrade-'));
  const source = join(dir, 'extension-dist'); const storage = join(dir, 'global-storage');
  const file = join(storage, 'bridge.json'); const key = randomBytes(32).toString('hex');
  const bridge = new McpBridge({ async openExperience() {} } as unknown as BridgeHost);
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined) env[name] = value;
  Object.assign(env, { DEVFORGE_DISCOVERY_FILE: file, DEVFORGE_PAIRING_KEY: key });
  try {
    await mkdir(source, { recursive: true });
    for (const name of ['stdio-proxy.cjs', 'bridge-discovery.cjs', 'relay-launcher.cjs']) await copyFile(resolve('apps/vscode-extension/src', name), join(source, name));
    const launcher = await relayInstaller.install(source, join(storage, 'relay'));
    await bridge.start(); await discovery.publish(file, key, bridge.config);
    const call = async () => {
      const client = new Client({ name: 'upgrade-test', version: '1' });
      try { await client.connect(new StdioClientTransport({ command: process.execPath, args: [launcher], env, stderr: 'pipe' })); return await client.callTool({ name: 'ide_show', arguments: {} }); }
      finally { await client.close(); }
    };
    assert.equal(((await call()).structuredContent as { status: string }).status, 'shown');
    const before = JSON.parse(await readFile(join(storage, 'relay', 'current.json'), 'utf8'));
    await appendFile(join(source, 'stdio-proxy.cjs'), '\n// Simulated compatible extension update.\n');
    assert.equal(await relayInstaller.install(source, join(storage, 'relay')), launcher);
    const after = JSON.parse(await readFile(join(storage, 'relay', 'current.json'), 'utf8'));
    assert.notEqual(after.release, before.release);
    bridge.dispose(); await bridge.start(); await discovery.publish(file, key, bridge.config);
    assert.equal(((await call()).structuredContent as { status: string }).status, 'shown');
  } finally { bridge.dispose(); await rm(dir, { recursive: true, force: true }); }
});

test('paired relay reconnects after endpoint rotation and rejects tampered discovery', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devforge-pair-'));
  const file = join(dir, 'bridge.json');
  const key = randomBytes(32).toString('hex');
  let shown = 0;
  const bridge = new McpBridge({ async openExperience() { shown++; } } as unknown as BridgeHost);
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) if (value !== undefined) env[name] = value;
  Object.assign(env, { DEVFORGE_DISCOVERY_FILE: file, DEVFORGE_PAIRING_KEY: key });
  const client = new Client({ name: 'paired-test', version: '1' });
  try {
    await bridge.start();
    const first = bridge.config;
    await discovery.publish(file, key, first);
    const envelope = await readFile(file, 'utf8');
    assert.ok(!envelope.includes(first.headers.Authorization));
    await assert.rejects(() => discovery.read(file, randomBytes(32).toString('hex')));
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve('apps/vscode-extension/src/stdio-proxy.cjs')], env, stderr: 'pipe' }));
    assert.equal(((await client.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown');
    bridge.dispose(); await bridge.start();
    assert.notEqual(bridge.config.headers.Authorization, first.headers.Authorization);
    await discovery.publish(file, key, bridge.config);
    assert.equal(((await client.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown');
    assert.equal(shown, 2);
    await writeFile(file, envelope.replace('"version":1', '"version":2'));
    await assert.rejects(() => discovery.read(file, key));
  } finally { await client.close(); bridge.dispose(); await rm(dir, { recursive: true, force: true }); }
});

test('project registry selects the right live host and fails closed for ambiguous windows', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'devforge-registry-'));
  const registry = join(dir, 'bridge-registry'), projectA = join(dir, 'a'), projectB = join(dir, 'b'), child = join(projectA, 'child');
  const key = randomBytes(32).toString('hex');
  let shownA = 0, shownB = 0;
  const a = new McpBridge({ async openExperience() { shownA++; } } as unknown as BridgeHost), b = new McpBridge({ async openExperience() { shownB++; } } as unknown as BridgeHost), duplicate = new McpBridge({} as BridgeHost);
  try {
    await mkdir(registry); await mkdir(child, { recursive: true }); await mkdir(projectB);
    await a.start(); await b.start();
    const aFile = join(registry, `${randomUUID()}.json`), bFile = join(registry, `${randomUUID()}.json`);
    await discovery.publish(aFile, key, { ...a.config, workspace: projectA });
    await discovery.publish(bFile, key, { ...b.config, workspace: projectB });
    assert.ok(!(await readFile(aFile, 'utf8')).includes(projectA), 'Workspace paths are encrypted');
    assert.equal((await discovery.select(registry, key, child)).url, a.config.url);
    assert.equal((await discovery.select(registry, key, projectB)).url, b.config.url);
    const env: Record<string, string> = {};
    for (const [name, value] of Object.entries(process.env)) if (value !== undefined) env[name] = value;
    Object.assign(env, { DEVFORGE_DISCOVERY_DIR: registry, DEVFORGE_PAIRING_KEY: key });
    const clientHome = join(dir, 'codex-home');
    const relay = { env: { DEVFORGE_DISCOVERY_FILE: join(dir, 'bridge-v1.json'), DEVFORGE_DISCOVERY_DIR: registry, DEVFORGE_PAIRING_KEY: key } };
    await provisionAssistantConnection(relay, projectA, clientHome);
    await provisionAssistantConnection(relay, projectA, clientHome);
    await assert.rejects(() => provisionAssistantConnection({ env: { ...relay.env, DEVFORGE_PAIRING_KEY: randomBytes(32).toString('hex') } }, projectA, clientHome), /already exists/, 'Pairing never overwrites a different existing connection');
    const oldEditor = join(dir, 'old-editor.exe'), newEditor = join(dir, 'new-editor.exe');
    await writeFile(oldEditor, 'old'); await writeFile(newEditor, 'new');
    await provisionAssistantConnection({ ...relay, command: oldEditor }, projectA, clientHome);
    const connectionFile = join(clientHome, 'devforge', 'connection.json');
    const originalConnection = await readFile(connectionFile, 'utf8');
    await assert.rejects(() => provisionAssistantConnection({ ...relay, command: newEditor }, projectA, clientHome, { onlyExisting: true }), /different editor/);
    await assert.rejects(() => provisionAssistantConnection({ ...relay, command: newEditor }, projectA, clientHome), /different editor/);
    await assert.rejects(() => provisionAssistantConnection({ command: newEditor, env: { ...relay.env, DEVFORGE_PAIRING_KEY: randomBytes(32).toString('hex') } }, projectA, clientHome, { allowEditorChange: true }), /already exists/);
    assert.equal(await readFile(connectionFile, 'utf8'), originalConnection);
    await provisionAssistantConnection({ ...relay, command: newEditor }, projectA, clientHome, { allowEditorChange: true });
    const updatedConnection = JSON.parse(await readFile(connectionFile, 'utf8'));
    assert.equal(updatedConnection.editor, await realpath(newEditor));
    assert.equal(updatedConnection.key, key);
    const pluginEnv: Record<string, string> = { ...env, CODEX_HOME: clientHome };
    delete pluginEnv.DEVFORGE_DISCOVERY_DIR; delete pluginEnv.DEVFORGE_PAIRING_KEY;
    const pluginClient = new Client({ name: 'assistant-plugin-test', version: '1' });
    try {
      await pluginClient.connect(new StdioClientTransport({ command: process.execPath, args: [resolve('plugins/devforge-assistant/dist/relay.cjs')], cwd: child, env: pluginEnv, stderr: 'pipe' }));
      assert.equal(((await pluginClient.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown');
      assert.equal(shownA, 1); assert.equal(shownB, 0, 'Plugin selects the active project');
    } finally { await pluginClient.close(); }
    const client = new Client({ name: 'project-selection-test', version: '1' });
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [resolve('apps/vscode-extension/src/stdio-proxy.cjs')], cwd: child, env, stderr: 'pipe' }));
      assert.equal(((await client.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown');
      assert.equal(shownA, 2); assert.equal(shownB, 0);
    } finally { await client.close(); }
    const legacyFile = join(dir, 'bridge-v1.json');
    await discovery.publish(legacyFile, key, b.config);
    const legacyEnv: Record<string, string> = { ...env, DEVFORGE_DISCOVERY_FILE: legacyFile }; delete legacyEnv.DEVFORGE_DISCOVERY_DIR;
    const legacyClient = new Client({ name: 'migrated-pairing-test', version: '1' });
    try {
      await legacyClient.connect(new StdioClientTransport({ command: process.execPath, args: [resolve('apps/vscode-extension/src/stdio-proxy.cjs')], cwd: child, env: legacyEnv, stderr: 'pipe' }));
      assert.equal(((await legacyClient.callTool({ name: 'ide_show', arguments: {} })).structuredContent as { status: string }).status, 'shown');
      assert.equal(shownA, 3); assert.equal(shownB, 0, 'Older paired config does not select the last publisher after registry migration');
    } finally { await legacyClient.close(); }
    await assert.rejects(() => discovery.select(registry, key, dir), /No running DevForge host/);
    await duplicate.start(); await discovery.publish(join(registry, `${randomUUID()}.json`), key, { ...duplicate.config, workspace: projectA });
    await assert.rejects(() => discovery.select(registry, key, projectA), /More than one/);
    duplicate.dispose();
    assert.equal((await discovery.select(registry, key, projectA)).url, a.config.url, 'Stopped hosts are ignored');
    a.dispose(); await a.start(); await discovery.publish(aFile, key, { ...a.config, workspace: projectA });
    assert.equal((await discovery.select(registry, key, projectA)).url, a.config.url, 'A rotated endpoint is discovered');
    await assert.rejects(() => discovery.select(registry, randomBytes(32).toString('hex'), projectA), /No running/);
  } finally { a.dispose(); b.dispose(); duplicate.dispose(); await rm(dir, { recursive: true, force: true }); }
});
