// Executed inside the real VS Code extension host via --extensionTestsPath.
const assert = require('node:assert/strict');
const vscode = require('vscode');
const path = require('node:path');

exports.run = async function run() {
  const internal = process.env.DEVFORGE_TEST_INTERNAL === '1';
  const extension = vscode.extensions.getExtension(internal ? 'eonsofstupid.devforge-internal' : 'eonsofstupid.devforge');
  assert.ok(extension, 'VS Code must discover the DevForge extension manifest');
  const api = await extension.activate();
  assert.ok(extension.isActive, 'DevForge must activate');
  assert.ok(api && typeof api.openExperience === 'function', 'Extension exposes real host operations');
  const commands = await vscode.commands.getCommands(true);
  assert.equal(commands.includes('devforge.internal.openWorkflows'), internal, 'Internal command exists only in the internal build');
  assert.equal(commands.includes('devforge.internal.replayPreview'), internal, 'Replay exists only in the internal build');
  assert.ok(commands.includes('devforge.open'), 'DevForge open command is registered');
  assert.ok(commands.includes('devforge.reviewFile'), 'DevForge document review command is registered');
  assert.ok(commands.includes('devforge.standaloneGuide'), 'Standalone guide command is registered');
  assert.ok(extension.packageJSON.contributes.keybindings.some(binding => binding.command === 'devforge.open' && binding.key === 'ctrl+shift+q'), 'The shortcut opens the DevForge view inside VS Code');
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'plan.md')));
  await vscode.window.showTextDocument(document);
  assert.match(document.getText(), /Original content/);
  await vscode.commands.executeCommand('devforge.open');
  const provider = vscode.languages.registerReferenceProvider({ scheme: 'file', language: 'markdown' }, {
    provideReferences(doc) { return [new vscode.Location(doc.uri, new vscode.Position(0, 2))]; }
  });
  const definitionProvider = vscode.languages.registerDefinitionProvider({ scheme: 'file', language: 'markdown' }, {
    provideDefinition(doc) { return new vscode.Location(doc.uri, new vscode.Position(0, 3)); }
  });
  const diagnosticCollection = vscode.languages.createDiagnosticCollection('devforge-test');
  diagnosticCollection.set(document.uri, [new vscode.Diagnostic(new vscode.Range(0, 1, 0, 2), 'Test diagnostic', vscode.DiagnosticSeverity.Warning)]);
  try {
    const refs = await api.references(document.uri.toString(), 0, 2);
    assert.equal(refs[0].line, 0, 'Uses the editor reference provider');
    assert.ok((await api.definitions(document.uri.toString(), 0, 2)).some(item => item.uri === document.uri.toString() && item.line === 0 && item.character === 3));
    assert.ok((await api.getFileDiagnostics(document.uri.toString())).some(item => item.line === 0 && item.character === 1 && item.severity === vscode.DiagnosticSeverity.Warning && item.message === 'Test diagnostic'));
  } finally { provider.dispose(); definitionProvider.dispose(); diagnosticCollection.dispose(); }
  const review = api.reviewDocument(document.uri.toString(), 'Test review');
  for (let attempt = 0; !api.current && attempt < 100; attempt++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.ok(api.pending, 'Review is pending a local decision');
  await api.onMessage({ type: 'saveDocument', uri: document.uri.toString(), content: '# Revised plan\n\nSaved via DevForge.\n', version: api.current.version, requestId: api.pending.id });
  const outcome = await review;
  assert.equal(outcome.status, 'saved'); assert.equal(outcome.changed, true);
  assert.match(document.getText(), /Saved via DevForge/);
  const fs = require('node:fs/promises');
  assert.match(await fs.readFile(document.uri.fsPath, 'utf8'), /Saved via DevForge/, 'Native save persisted to disk');
  {
    // One real VS Code-hosted flow proves previews and apply ignore private project data,
    // including explicit paths and a junction alias resolving into that data.
    const workspace = process.env.DEVFORGE_TEST_WORKSPACE;
    const privateDir = path.join(workspace, '.ai', 'chats');
    await fs.mkdir(privateDir, { recursive: true });
    const privateFile = path.join(privateDir, 'session.txt');
    await fs.writeFile(privateFile, 'private-flow-sentinel');
    for (const area of ['sessions', 'experiments', 'runs']) {
      await fs.mkdir(path.join(workspace, '.ai', area), { recursive: true });
      await fs.writeFile(path.join(workspace, '.ai', area, 'record.txt'), 'private-flow-sentinel');
    }
    const publicFile = path.join(workspace, 'public-flow.txt');
    await fs.writeFile(publicFile, 'private-flow-sentinel');
    const alias = path.join(workspace, 'chat-alias');
    await fs.symlink(privateDir, alias, process.platform === 'win32' ? 'junction' : 'dir');
    let privateProgress = false;
    const privateParent = await api.workspaceReplace.create('private-flow-sentinel', 'changed', '.ai', { onProgress: () => { privateProgress = true; } });
    assert.equal(privateParent.matches, 0);
    assert.equal(privateProgress, false, 'Private files are excluded before progress totals');
    const preview = await api.previewWorkspaceReplace('private-flow-sentinel', 'public-change');
    assert.deepEqual(preview.affected.map(file => file.path), ['public-flow.txt']);
    assert.equal(preview.matches, 1, 'Private match must not affect reported matches');
    await assert.rejects(() => api.workspaceReplace.create('private-flow-sentinel', 'changed', '.ai/chats/session.txt'), /Private DevForge data/);
    for (const area of ['sessions', 'experiments', 'runs']) await assert.rejects(() => api.workspaceReplace.create('private-flow-sentinel', 'changed', `.ai/${area}`), /Private DevForge data/);
    await assert.rejects(() => api.workspaceReplace.create('private-flow-sentinel', 'changed', 'chat-alias'), /Private DevForge data/);
    await assert.rejects(() => api.searchInWorkspace('private-flow-sentinel', 'changed', '.ai/chats'), /Private DevForge data/);
    await assert.rejects(() => api.searchInWorkspace('private-flow-sentinel', 'changed', 'chat-alias'), /Private DevForge data/);
    if (process.platform === 'win32') await assert.rejects(() => api.workspaceReplace.create('private-flow-sentinel', 'changed', '.AI/CHATS'), /Private DevForge data/);
    // Explicit rejected requests invalidate old previews; obtain a fresh approval target.
    const fresh = await api.previewWorkspaceReplace('private-flow-sentinel', 'public-change');
    await api.onMessage({ type: 'replaceApply', id: fresh.previewId });
    assert.equal(api.workspaceReplaceStatus(fresh.previewId).status, 'applied');
    const publicDoc = await vscode.workspace.openTextDocument(vscode.Uri.file(publicFile));
    assert.equal(publicDoc.getText(), 'public-change');
    assert.equal(await fs.readFile(privateFile, 'utf8'), 'private-flow-sentinel');
  }
  assert.equal((await api.reviewDocument(document.uri.toString())).status, 'busy', 'An open review cannot be replaced by an agent');
  await api.onMessage({ type: 'closeReview' });
  const listing = await api.listReviewDocuments();
  assert.ok(listing.files.includes('plan.md'), 'Discovers the plan in the actual workspace');
  await assert.rejects(() => api.reviewWorkspaceFile('../plan.md'), /workspace-relative/);
  await assert.rejects(() => api.reviewWorkspaceFile('C:\\outside.md'), /workspace-relative/);
  const relativeReview = api.reviewWorkspaceFile('plan.md', undefined, 'Review the revised plan');
  for (let attempt = 0; !api.pending && attempt < 100; attempt++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.ok(api.pending, 'Workspace-relative review waits for a local decision');
  await api.onMessage({ type: 'closeReview' });
  assert.equal((await relativeReview).status, 'cancelled');
  const search = await api.searchInWorkspace('Saved via DevForge', 'Updated');
  assert.equal(search.status, 'shown', 'Opens the native workspace search UI without applying changes');
  assert.match(document.getText(), /Saved via DevForge/, 'Opening native search does not edit the document');
  assert.equal((await api.searchInWorkspace('Saved via DevForge', 'Updated', 'plan.md')).status, 'shown', 'Native search accepts a workspace file scope');
  await assert.rejects(() => api.searchInWorkspace('value', 'value', '../outside'), /project-relative/);
  await assert.rejects(() => api.searchInWorkspace('value', 'value', '${env:SECRET}'), /Variable expressions/);
  await assert.rejects(() => api.searchInWorkspace('${env:SECRET}', 'value'), /Variable expressions/);
  await assert.rejects(() => api.searchInWorkspace('value', '${env:SECRET}'), /Variable expressions/);
  {
  await fs.writeFile(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'second.md'), 'Saved via DevForge again.\n');
  const proposal = await api.workspaceReplace.create('Saved via DevForge', 'Updated');
  assert.equal(proposal.matches, 2);
  assert.equal(proposal.files.length, 2);
  const scanController = new AbortController();
  await assert.rejects(() => api.workspaceReplace.create('Saved via DevForge', 'Updated', '', { signal: scanController.signal, onProgress: () => scanController.abort() }), /cancelled/);
  const proposalAfterCancel = await api.workspaceReplace.create('Saved via DevForge', 'Updated');
  assert.equal(proposalAfterCancel.matches, 2, 'A cancelled scan can be safely rerun');
  assert.match(document.getText(), /Saved via DevForge/, 'Preview does not mutate');
  assert.match(api.workspaceReplace.file(proposalAfterCancel.id, 0).after, /Updated/);
  await api.onMessage({ type: 'replaceNativeDiff', id: proposalAfterCancel.id, index: 0 });
  assert.ok(vscode.window.tabGroups.all.some(group => group.tabs.some(tab => tab.label.includes('DevForge preview'))), 'Preview opens the native VS Code diff editor');
  assert.match(document.getText(), /Saved via DevForge/, 'Opening the native diff does not edit the file');
  const applied = await api.workspaceReplace.apply(proposalAfterCancel.id);
  assert.equal(applied.status, 'applied');
  assert.match(document.getText(), /Updated/, 'Native edit changes the open document');
  assert.match(await fs.readFile(document.uri.fsPath, 'utf8'), /Saved via DevForge/, 'Applying does not itself save');
  await assert.rejects(() => api.workspaceReplace.apply(proposalAfterCancel.id), /no longer available/);
  const oneFilePreview = await api.workspaceReplace.create('Updated', 'SingleFile');
  const secondIndex = oneFilePreview.files.findIndex(file => file.path === 'second.md');
  assert.ok(secondIndex >= 0);
  const oneFileResult = await api.workspaceReplace.apply(oneFilePreview.id, secondIndex);
  assert.equal(oneFileResult.status, 'applied');
  assert.deepEqual(oneFileResult.affected.map(file => file.path), ['second.md']);
  assert.equal(oneFileResult.remainingFiles, 1);
  assert.match(document.getText(), /Updated/, 'Applying one file leaves other files unchanged');
  const secondDocument = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'second.md')));
  assert.match(secondDocument.getText(), /SingleFile/);
  const undoSingle = new vscode.WorkspaceEdit();
  undoSingle.replace(secondDocument.uri, new vscode.Range(secondDocument.positionAt(0), secondDocument.positionAt(secondDocument.getText().length)), 'Updated again.\n');
  assert.equal(await vscode.workspace.applyEdit(undoSingle), true);
  const stale = await api.workspaceReplace.create('Updated', 'Changed');
  const intervening = new vscode.WorkspaceEdit();
  intervening.insert(document.uri, new vscode.Position(0, 0), 'Intervening edit\n');
  assert.equal(await vscode.workspace.applyEdit(intervening), true);
  await assert.rejects(() => api.workspaceReplace.apply(stale.id), /changed since the preview/);
  const scoped = await api.workspaceReplace.create('Updated', 'Final', 'second.md');
  assert.equal(scoped.files.length, 1);
  assert.equal(scoped.files[0].path, 'second.md');
  const changedSet = await api.workspaceReplace.create('Updated', 'Final');
  await fs.writeFile(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'added.md'), 'Updated\n');
  await assert.rejects(() => api.workspaceReplace.apply(changedSet.id), /changed since the preview/);
  await fs.unlink(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'added.md'));
  const bulk = path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'bulk');
  await fs.mkdir(bulk);
  await Promise.all(Array.from({ length: 505 }, (_, index) => fs.writeFile(path.join(bulk, `file-${index}.txt`), index === 504 ? 'unique-bulk-needle' : 'ordinary text')));
  const bulkPreview = await api.workspaceReplace.create('unique-bulk-needle', 'replacement', 'bulk');
  assert.equal(bulkPreview.incomplete, false, 'Projects are not truncated at 500 files');
  assert.equal(bulkPreview.matches, 1);
  await assert.rejects(() => api.workspaceReplace.create('Updated', 'Final', '../outside'), /project-relative/);
  const restore = new vscode.WorkspaceEdit();
  restore.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(document.getText().length)), '# Revised plan\n\nSaved via DevForge.\n');
  assert.equal(await vscode.workspace.applyEdit(restore), true);
  }
  await api.bridge.start();
  const firstPair = await api.pairedRelayConfig();
  await api.pairing.stop();
  await api.context.globalState.update('devforge.autoStartPairedBridge', undefined);
  assert.equal(api.bridge.stats().running, false);
  assert.equal(await api.restorePairedBridge(), true, 'A pairing from an earlier release can restore without a new setting');
  assert.equal(api.bridge.stats().running, true);
  const firstBridgeToken = api.bridge.config.headers.Authorization;
  const firstAnnouncement = await fs.readFile(firstPair.env.DEVFORGE_DISCOVERY_FILE, 'utf8');
  assert.ok(!firstAnnouncement.includes(firstBridgeToken), 'Announcement does not expose the live bearer token');
  api.bridge.dispose();
  await api.startPairedBridge();
  const secondPair = await api.pairedRelayConfig();
  const pairedCodex = await api.pairedCodexConfig();
  assert.ok(pairedCodex.includes('[mcp_servers.devforge]') && pairedCodex.includes('DEVFORGE_DISCOVERY_FILE') && pairedCodex.includes('DEVFORGE_PAIRING_KEY'));
  assert.equal(firstPair.env.DEVFORGE_PAIRING_KEY, secondPair.env.DEVFORGE_PAIRING_KEY, 'Pairing survives a bridge restart');
  assert.equal(firstPair.args[0], secondPair.args[0], 'Relay entry point stays stable across bridge starts');
  assert.ok(!firstPair.args[0].includes('eonsofstupid.devforge-0.'), 'Relay is not installed under the versioned VSIX directory');
  assert.notEqual(api.bridge.config.headers.Authorization, firstBridgeToken, 'Bridge token rotates on restart');
  assert.notEqual(await fs.readFile(firstPair.env.DEVFORGE_DISCOVERY_FILE, 'utf8'), firstAnnouncement);
  const config = api.bridge.config;
  const claudeConfig = await api.claudeDesktopConfig();
  assert.equal(claudeConfig.mcpServers.devforge.command, process.execPath);
  assert.equal(claudeConfig.mcpServers.devforge.env.DEVFORGE_MCP_URL, config.url);
  assert.equal(claudeConfig.mcpServers.devforge.env.DEVFORGE_MCP_TOKEN, config.headers.Authorization.slice(7));
  const codexConfig = await api.codexConfig();
  assert.ok(codexConfig.includes('[mcp_servers.devforge]'));
  assert.ok(codexConfig.includes(`url = ${JSON.stringify(config.url)}`));
  assert.ok(codexConfig.includes(`Authorization = ${JSON.stringify(config.headers.Authorization)}`));
  assert.ok(codexConfig.includes('tool_timeout_sec = 600'));
  // Launch exactly the command and environment that would be copied for Claude,
  // then run a real MCP initialize through stdio and the authenticated bridge.
  const { spawn } = require('node:child_process');
  const readline = require('node:readline');
  const relay = claudeConfig.mcpServers.devforge;
  const child = spawn(relay.command, relay.args, { env: { ...process.env, ...relay.env }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const lines = readline.createInterface({ input: child.stdout });
  let timer;
  try {
    const reply = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Claude stdio relay initialize timed out')), 15000);
      child.once('error', reject);
      child.once('exit', code => reject(new Error(`Claude stdio relay exited before initialization: ${code}`)));
      lines.once('line', line => { try { resolve(JSON.parse(line)); } catch (error) { reject(error); } });
    });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 51, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-proxy-test', version: '1' } } }) + '\n');
    const initialized = await reply;
    assert.equal(initialized.id, 51);
    assert.equal(initialized.result.serverInfo.name, 'devforge-ide');
  } finally { clearTimeout(timer); lines.close(); child.kill(); }
  const denied = await fetch(config.url, { method: 'POST', body: '{}' });
  assert.equal(denied.status, 403, 'Bridge requires its token');
  const response = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'host-test', version: '1' } } }) });
  assert.equal(response.status, 200, 'Actual extension-host MCP initializes');
  const toolResponse = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'ide_show_learning', arguments: { interactionId: 'did-you-know.undo' } } }) });
  const toolResult = await toolResponse.json();
  assert.equal(toolResult.result.structuredContent.status, 'requested', 'Learning request reached the real extension host');
  let standaloneUrl;
  api.standalone.launch = async url => { standaloneUrl = url; };
  let standaloneCommandTimer;
  try {
    await Promise.race([
      vscode.commands.executeCommand('devforge.standaloneGuide'),
      new Promise((_, reject) => { standaloneCommandTimer = setTimeout(() => reject(new Error('Standalone command waited for IDE input')), 3000); })
    ]);
    assert.ok(standaloneUrl, 'The shortcut command requests the standalone window without an IDE input prompt');
  } finally { clearTimeout(standaloneCommandTimer); }
  {
    const mcpHeaders = { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' };
    const callTool = async (id, name, args) => (await (await fetch(config.url, { method: 'POST', headers: mcpHeaders, body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) })).json()).result.structuredContent;
    const waitingForReview = callTool(92, 'ide_wait_native_search_review', { timeoutMs: 15000 });
    // Simulate the source-only workbench contract in stock VS Code. This verifies
    // the bridge and cancellation, not native replacement or visual presentation.
    if (!process.env.DEVFORGE_VSCODE_DEV_ROOT) {
    const nativeFixtureUri = vscode.Uri.file(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'second.md')).toString();
      const nativeFixtureSnapshot = JSON.stringify({ workspace: 'test', versions: [], search: { status: 'ready', query: 'Updated', replacement: 'Reviewed', include: 'second.md', exclude: '', regex: false, caseSensitive: true, wholeWord: false, preserveCase: false, onlyOpenEditors: false, onlyChangedFiles: false, useExcludesAndIgnoreFiles: true, files: [{ uri: nativeFixtureUri, count: 1, matches: [{ before: 'Updated', after: 'Reviewed', contextBefore: '', contextAfter: '', line: 1, range: {} }] }] } });
    const nativeStubs = [
      vscode.commands.registerCommand('devforge.nativeSearch.beginReview', () => true),
      vscode.commands.registerCommand('devforge.nativeSearch.capture', () => ({ status: 'ready', snapshot: nativeFixtureSnapshot })),
      vscode.commands.registerCommand('devforge.nativeSearch.openFile', () => true),
      vscode.commands.registerCommand('devforge.nativeSearch.apply', () => ({ status: 'cancelled' })),
      vscode.commands.registerCommand('devforge.nativeSearch.cancel', () => true),
      vscode.commands.registerCommand('devforge.nativeSearch.moveReviewWindow', () => true)
    ];
    try {
      const nativeReview = await callTool(83, 'ide_native_search_review', { query: 'Updated', replacement: 'Reviewed', scope: 'second.md' });
      assert.equal(nativeReview.status, 'awaiting_review');
      assert.equal((await waitingForReview).requestId, nativeReview.requestId, 'waiting assistant receives the actual review');
      assert.equal(nativeReview.assistantReview, 'pending');
      assert.equal(nativeReview.affected, undefined, 'Paths are withheld until the local person shares the preview');
      const reviewArgs = { requestId: nativeReview.requestId, revision: nativeReview.revision };
      assert.equal((await callTool(86, 'ide_native_search_submit_review', { ...reviewArgs, verdict: 'reviewed', findings: [] })).status, 'unavailable', 'Review cannot be reported before local sharing consent');
      // Simulate only the local consent decision; exercise real MCP, pagination,
      // snapshot correlation, assistant report and the existing native apply route.
      api.nativeSearchReview.assistantReview.shared = true;
      assert.equal((await callTool(87, 'ide_native_search_submit_review', { ...reviewArgs, verdict: 'reviewed', findings: [] })).status, 'incomplete_evidence');
      const evidence = await callTool(88, 'ide_native_search_evidence', { ...reviewArgs, offset: 0, limit: 20 });
      assert.equal(evidence.status, 'ok'); assert.equal(evidence.matches[0].path, 'second.md');
      assert.equal((await callTool(89, 'ide_native_search_submit_review', { ...reviewArgs, verdict: 'reviewed', findings: [] })).status, 'recorded');
      assert.equal((await callTool(90, 'ide_native_search_status', { requestId: nativeReview.requestId })).assistantReview, 'reviewed');
      await api.nativeSearchReview.onMessage({ type: 'apply', id: nativeReview.requestId, scope: 'all' });
      assert.equal((await callTool(84, 'ide_native_search_status', { requestId: nativeReview.requestId })).status, 'awaiting_review');
      await api.nativeSearchReview.onMessage({ type: 'cancel', id: nativeReview.requestId });
      assert.equal((await callTool(85, 'ide_native_search_status', { requestId: nativeReview.requestId })).status, 'cancelled');
    } finally { nativeStubs.forEach(stub => stub.dispose()); }
    } else {
      // Uses the patched workbench's real search result and replacement preview.
      const nativeReview = await callTool(83, 'ide_native_search_review', { query: 'Updated', replacement: 'Reviewed', scope: 'second.md' });
      assert.equal(nativeReview.status, 'awaiting_review');
      assert.equal((await waitingForReview).requestId, nativeReview.requestId, 'waiting assistant receives the actual native review');
      assert.equal(nativeReview.matches, 1);
      const reviewArgs = { requestId: nativeReview.requestId, revision: nativeReview.revision };
      assert.equal((await callTool(86, 'ide_native_search_submit_review', { ...reviewArgs, verdict: 'reviewed', findings: [] })).status, 'unavailable');
      api.nativeSearchReview.assistantReview.shared = true; // Only the local sharing decision is simulated.
      assert.equal((await callTool(87, 'ide_native_search_submit_review', { ...reviewArgs, verdict: 'reviewed', findings: [] })).status, 'incomplete_evidence');
      const evidence = await callTool(88, 'ide_native_search_evidence', { ...reviewArgs, offset: 0, limit: 20 });
      assert.equal(evidence.status, 'ok'); assert.equal(evidence.matches[0].path, 'second.md');
      assert.equal((await callTool(89, 'ide_native_search_submit_review', { ...reviewArgs, verdict: 'concerns', findings: ['Check the proposed wording.'] })).status, 'recorded');
      assert.equal((await callTool(90, 'ide_native_search_status', { requestId: nativeReview.requestId })).assistantReview, 'concerns');
      const selected = api.nativeSearchReview.review;
      assert.equal(await vscode.commands.executeCommand('devforge.nativeSearch.openFile', selected.files[0].uri, selected.snapshot), true);
      const edited = await vscode.workspace.openTextDocument(vscode.Uri.parse(selected.files[0].uri));
      const original = edited.getText();
      const edit = new vscode.WorkspaceEdit(); edit.insert(edited.uri, edited.positionAt(original.length), '\nchanged during review');
      assert.equal(await vscode.workspace.applyEdit(edit), true);
      assert.equal((await callTool(91, 'ide_native_search_evidence', { ...reviewArgs, offset: 0, limit: 20 })).status, 'changed', 'Stale evidence cannot be re-shared as current');
      assert.equal((await vscode.commands.executeCommand('devforge.nativeSearch.apply', selected.snapshot, null, 'a4d664db-318e-4f87-b0b2-10ee8260ac3a')).status, 'changed');
      const restore = new vscode.WorkspaceEdit(); restore.replace(edited.uri, new vscode.Range(edited.positionAt(0), edited.positionAt(edited.getText().length)), original);
      assert.equal(await vscode.workspace.applyEdit(restore), true);
      await api.nativeSearchReview.onMessage({ type: 'cancel', id: nativeReview.requestId });
    }
    const liveDefinition = vscode.languages.registerDefinitionProvider({ scheme: 'file', language: 'markdown' }, { provideDefinition(doc) { return new vscode.Location(doc.uri, new vscode.Position(0, 3)); } });
    const liveDiagnostics = vscode.languages.createDiagnosticCollection('devforge-mcp-test');
    liveDiagnostics.set(document.uri, [new vscode.Diagnostic(new vscode.Range(0, 1, 0, 2), 'MCP diagnostic', vscode.DiagnosticSeverity.Warning)]);
    try {
      const definition = await callTool(80, 'ide_definitions', { uri: document.uri.toString(), line: 0, character: 2 });
      const diagnostics = await callTool(81, 'ide_diagnostics', { uri: document.uri.toString() });
      assert.equal(definition.status, 'ok');
      assert.ok(definition.locations.some(item => item.uri === document.uri.toString() && item.line === 0 && item.character === 3));
      assert.equal(diagnostics.status, 'ok');
      assert.ok(diagnostics.diagnostics.some(item => item.line === 0 && item.character === 1 && item.severity === vscode.DiagnosticSeverity.Warning && item.message === 'MCP diagnostic'));
      const privateUri = vscode.Uri.file(path.join(process.env.DEVFORGE_TEST_WORKSPACE, '.ai', 'chats', 'session.txt')).toString();
      assert.equal((await callTool(82, 'ide_diagnostics', { uri: privateUri })).status, 'error');
    } finally { liveDefinition.dispose(); liveDiagnostics.dispose(); }
    const started = await callTool(70, 'ide_preview_workspace_replace', { query: 'Updated', replacement: 'Reviewed', scope: 'second.md' });
    assert.equal(started.status, 'awaiting_review', 'MCP opens the VS Code review with a dry-run preview');
    const surface = new URL(standaloneUrl);
    const headers = { Authorization: `Bearer ${new URLSearchParams(surface.hash.slice(1)).get('token')}`, 'Content-Type': 'application/json', Origin: surface.origin };
    const local = async (path, body) => { const response = await fetch(`${surface.origin}/replace/${path}`, { method: 'POST', headers, body: JSON.stringify(body) }); assert.equal(response.status, 200); return response.json(); };
    assert.equal((await callTool(71, 'ide_workspace_replace_status', { requestId: started.requestId })).status, 'awaiting_review');
    const before = await vscode.workspace.openTextDocument(vscode.Uri.file(path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'second.md')));
    assert.match(before.getText(), /Updated/, 'MCP request does not edit');
    assert.equal(started.matches, 1);
    assert.match(api.workspaceReplace.file(started.requestId, 0).after, /Reviewed/);
    await api.onMessage({ type: 'replaceApply', id: started.requestId });
    const appliedReview = await callTool(72, 'ide_workspace_replace_status', { requestId: started.requestId });
    assert.equal(appliedReview.status, 'applied');
    assert.equal(appliedReview.verification, 'editor_content_matches_preview');
    assert.equal(appliedReview.persisted, false, 'A native edit is not claimed as saved');
    assert.equal(appliedReview.affected[0].path, 'second.md');
    assert.match(before.getText(), /Reviewed/);
    const outcome = await callTool(73, 'ide_workspace_replace_status', { requestId: started.requestId });
    assert.equal(outcome.status, 'applied'); assert.equal(outcome.affected[0].path, 'second.md');
    if (internal) {
      await api.diagnostics.ready;
      await api.diagnostics.writeQueue;
      assert.equal(api.diagnostics.storageStatus, 'Local SQLite history', 'Actual extension host opens local SQLite');
      assert.ok(api.diagnostics.store.recent(200).some(event => event.phase === 'Apply result'), 'Real operation evidence is saved in SQLite');
      await vscode.commands.executeCommand('devforge.internal.openWorkflows');
      const html = api.diagnostics.panel.webview.html;
      assert.match(html, /Workflow diagnostics/);
      assert.match(html, /Preview completeness gate/);
      assert.match(html, /Apply result/);
      assert.doesNotMatch(html, /Updated|Reviewed/, 'Diagnostic view does not include search or replacement text');
      assert.match(html, /tokens and cost are unavailable/);
      const oversized = path.join(process.env.DEVFORGE_TEST_WORKSPACE, 'oversized.txt');
      await fs.writeFile(oversized, Buffer.alloc(11 * 1024 * 1024, 65));
      try {
        const blocked = await api.previewWorkspaceReplace('needle', 'replacement', 'oversized.txt');
        assert.ok(blocked.skipped > 0, 'Actual scan reports the oversized file as skipped');
        assert.match(api.diagnostics.panel.webview.html, /Incomplete preview nudge/, 'Real incomplete preview requests the native nudge');
        assert.match(api.diagnostics.panel.webview.html, /requested from VS Code/);
        const recorded = api.diagnostics.events.findLast(event => event.signal?.type === 'workspace.replace.preview');
        assert.deepEqual(recorded.signal, { type: 'workspace.replace.preview', version: 1, incomplete: false, skipped: blocked.skipped }, 'Replay uses the sanitized facts from the real scan');
        await assert.rejects(() => api.workspaceReplace.apply(blocked.previewId), /incomplete or empty/);
      } finally { await fs.unlink(oversized); }
    }
  }
  if (process.env.DEVFORGE_TEST_CODEX_EXE) await require('./codex-app-server.cjs')({ api, workspace: process.env.DEVFORGE_TEST_WORKSPACE, standaloneUrl });
  const standaloneResponse = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'ui_start_guidance', arguments: { query: 'Saved via DevForge', replacement: 'Updated' } } }) });
  const standaloneResult = (await standaloneResponse.json()).result.structuredContent;
  assert.equal(standaloneResult.status, 'accepted', 'MCP request starts the separate guidance runtime');
  const standalone = new URL(standaloneUrl);
  const localHeaders = { Authorization: `Bearer ${new URLSearchParams(standalone.hash.slice(1)).get('token')}`, 'Content-Type': 'application/json', Origin: standalone.origin };
  const action = async body => (await fetch(`${standalone.origin}/action`, { method: 'POST', headers: localHeaders, body: JSON.stringify(body) })).json();
  await action({ type: 'presented', requestId: standaloneResult.requestId });
  await action({ type: 'act', requestId: standaloneResult.requestId, action: 'next' });
  await action({ type: 'act', requestId: standaloneResult.requestId, action: 'open_search' });
  await action({ type: 'act', requestId: standaloneResult.requestId, action: 'finish' });
  assert.equal(api.standaloneGuideStatus(standaloneResult.requestId).search, 'shown', 'A local action reached native search');
  const statusResponse = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'ui_guidance_status', arguments: { requestId: standaloneResult.requestId } } }) });
  assert.equal((await statusResponse.json()).result.structuredContent.status, 'completed', 'The correlated outcome is available over MCP');
  const guideResponse = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'ide_guide_find_replace', arguments: { query: 'Saved via DevForge', replacement: 'Updated' } } }) });
  const guideResult = await guideResponse.json();
  assert.equal(guideResult.result.structuredContent.status, 'requested', 'Guided search request reached the real extension host');
  const beforeNativeRequest = document.getText();
  const routedResponse = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'ide_execute_intent', arguments: { request: { intent: 'find_replace', query: 'Saved via DevForge', replacement: 'Updated', scope: 'plan.md' } } } }) });
  const routedResult = (await routedResponse.json()).result.structuredContent;
    if (process.env.DEVFORGE_VSCODE_DEV_ROOT) {
      assert.equal(routedResult.status, 'awaiting_review', `Structured intent opens the native review (${routedResult.code ?? 'no error'})`);
      assert.equal(routedResult.route, 'ide_native_search_review');
      await api.nativeSearchReview.onMessage({ type: 'cancel', id: routedResult.requestId });
    } else {
      assert.equal(routedResult.status, 'requested', 'Structured intent reaches the actual VS Code host');
      assert.equal(routedResult.route, 'ide_find_replace');
      assert.equal(routedResult.results, 'unavailable');
      assert.equal(routedResult.replacement, 'not_applied');
    }
  assert.equal(document.getText(), beforeNativeRequest, 'AI native-search request does not edit the project');
  assert.match(await fs.readFile(document.uri.fsPath, 'utf8'), /Saved via DevForge/, 'Requesting a guide does not edit the file');
  const reviewRequest = fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'ide_review_workspace_file', arguments: { path: 'plan.md', purpose: 'Review the plan' } } }) });
  for (let attempt = 0; !api.pending && attempt < 100; attempt++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.ok(api.pending, 'Actual MCP review request waits for the developer');
  await api.onMessage({ type: 'closeReview' });
  const reviewResponse = await reviewRequest;
  assert.equal((await reviewResponse.json()).result.structuredContent.status, 'cancelled');
  const outsideResponse = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'ui_review_workspace_document', arguments: { path: '../plan.md' } } }) });
  assert.equal((await outsideResponse.json()).result.structuredContent.status, 'error', 'MCP document review cannot escape the workspace');
  // Real MCP request and real VS Code workspace document, with a simulated
  // standalone surface making the user decision through the authenticated API.
  const standaloneReview = fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'ui_review_workspace_document', arguments: { path: 'plan.md', purpose: 'Review the plan' } } }) });
  let standaloneDocument;
  for (let attempt = 0; attempt < 100; attempt++) {
    const response = await fetch(`${standalone.origin}/document`, { headers: localHeaders });
    const state = await response.json();
    if (state.active) { standaloneDocument = state.active; break; }
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.ok(standaloneDocument, 'MCP request presents a workspace file for standalone review');
  assert.equal(standaloneDocument.purpose, 'Review the plan');
  assert.match(standaloneDocument.content, /Saved via DevForge/);
  assert.equal((await fetch(`${standalone.origin}/document`)).status, 403, 'Document content requires the surface token');
  const invalidSave = await fetch(`${standalone.origin}/document/save`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: '00000000-0000-4000-8000-000000000000', content: 'Unauthorized edit', version: standaloneDocument.version }) });
  assert.ok(!invalidSave.ok, 'A decision for a different request cannot save');
  assert.doesNotMatch(await fs.readFile(document.uri.fsPath, 'utf8'), /Unauthorized edit/);
  const saveResponse = await fetch(`${standalone.origin}/document/save`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: standaloneDocument.requestId, content: '# Updated plan\n\nReviewed visually.\n', version: standaloneDocument.version }) });
  assert.equal(saveResponse.status, 200, 'A matching user save reaches the IDE');
  const reviewed = (await (await standaloneReview).json()).result.structuredContent;
  assert.equal(reviewed.status, 'saved');
  assert.equal(reviewed.changed, true);
  assert.match(await fs.readFile(document.uri.fsPath, 'utf8'), /Reviewed visually/, 'The native IDE saved the reviewed content');
  const staleReview = fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'ui_review_workspace_document', arguments: { path: 'plan.md' } } }) });
  let staleDocument;
  for (let attempt = 0; attempt < 100; attempt++) {
    const state = await (await fetch(`${standalone.origin}/document`, { headers: localHeaders })).json();
    if (state.active && state.active.requestId !== standaloneDocument.requestId) { staleDocument = state.active; break; }
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.ok(staleDocument, 'Second review is shown');
  const externalEdit = new vscode.WorkspaceEdit();
  externalEdit.insert(document.uri, new vscode.Position(0, 0), 'Concurrent change\n');
  assert.equal(await vscode.workspace.applyEdit(externalEdit), true);
  const staleSave = await fetch(`${standalone.origin}/document/save`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: staleDocument.requestId, content: 'Do not overwrite', version: staleDocument.version }) });
  assert.ok(!staleSave.ok, 'Stale standalone review cannot overwrite a changed editor document');
  assert.match(document.getText(), /Concurrent change/);
  const cancel = await fetch(`${standalone.origin}/document/cancel`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: staleDocument.requestId }) });
  assert.equal(cancel.status, 200);
  assert.equal((await (await staleReview).json()).result.structuredContent.status, 'cancelled');
  const fileBeforeProposal = await fs.readFile(document.uri.fsPath, 'utf8');
  const submitProposal = (id, kind) => fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'ui_review_instruction', arguments: { kind, title: 'A proposed instruction', content: 'Original proposal' } } }) });
  const nextProposal = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const state = await (await fetch(`${standalone.origin}/document`, { headers: localHeaders })).json();
      if (state.active?.kind === 'instruction.proposal') return state.active;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('Instruction proposal was not presented');
  };
  const proposalCall = submitProposal(12, 'rule');
  const proposal = await nextProposal();
  assert.equal(proposal.scope.kind, 'workspace');
    const approvedResponse = await fetch(`${standalone.origin}/document/save`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: proposal.requestId, content: 'Edited proposal', version: proposal.version, suppressFuture: true }) });
  assert.equal(approvedResponse.status, 200);
  assert.deepEqual((await (await proposalCall).json()).result.structuredContent, { status: 'approved', changed: true, content: 'Edited proposal' });
    const suppressed = (await (await submitProposal(30, 'rule')).json()).result.structuredContent;
    assert.equal(suppressed.status, 'not_presented');
    assert.match(suppressed.message, /not approval/);
    await api.resetReviewPreferences();
    const planCall = fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 31, method: 'tools/call', params: { name: 'ui_review_plan', arguments: { title: 'Test plan', content: '# Plan\n\n## First step\nCheck the result.' } } }) });
    let plan;
    for (let attempt = 0; attempt < 100; attempt++) {
      const state = await (await fetch(`${standalone.origin}/document`, { headers: localHeaders })).json();
      if (state.active?.kind === 'plan.proposal') { plan = state.active; break; }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(plan.proposalType, 'plan');
    const planSave = await fetch(`${standalone.origin}/document/save`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: plan.requestId, content: '# Revised plan', version: plan.version }) });
    assert.equal(planSave.status, 200);
    assert.deepEqual((await (await planCall).json()).result.structuredContent, { status: 'approved', changed: true, content: '# Revised plan' });
    const signalId = '0d1d3780-489e-4a09-89ae-a75c26a63d73';
    const adrCall = fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 32, method: 'tools/call', params: { name: 'ui_present_document', arguments: { signal: { schemaVersion: 1, requestId: signalId, kind: 'adr', title: 'Decision', content: '# Private decision text\n\n## Context\nExample.' } } } }) });
    let adr;
    for (let attempt = 0; attempt < 100; attempt++) {
      const state = await (await fetch(`${standalone.origin}/document`, { headers: localHeaders })).json();
      if (state.active?.kind === 'adr.proposal') { adr = state.active; break; }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(adr.proposalType, 'adr');
    assert.equal(adr.requestId, signalId);
    assert.equal((await fetch(`${standalone.origin}/document/presented`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: adr.requestId }) })).status, 200);
    assert.equal((await fetch(`${standalone.origin}/document/cancel`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: adr.requestId }) })).status, 200);
    assert.deepEqual((await (await adrCall).json()).result.structuredContent, { status: 'rejected', requestId: signalId });
    const repeated = await fetch(config.url, { method: 'POST', headers: { ...config.headers, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'MCP-Protocol-Version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: 33, method: 'tools/call', params: { name: 'ui_present_document', arguments: { signal: { schemaVersion: 1, requestId: signalId, kind: 'adr', title: 'Decision', content: '# Repeat' } } } }) });
    assert.equal((await repeated.json()).result.structuredContent.status, 'conflict', 'Recent duplicate signals do not reopen a review');
    const trace = await (await fetch(`${standalone.origin}/review-trace`, { headers: localHeaders })).json();
    assert.deepEqual(trace.events.filter(event => event.requestId === adr.requestId).map(event => event.phase), ['requested', 'presented', 'rejected']);
    assert.ok(!JSON.stringify(trace).includes('Private decision text'), 'Trace excludes document contents');
  assert.equal(await fs.readFile(document.uri.fsPath, 'utf8'), fileBeforeProposal, 'Approving text does not write files');
  const rejectedCall = submitProposal(13, 'memory');
  const rejected = await nextProposal();
  await fetch(`${standalone.origin}/document/cancel`, { method: 'POST', headers: localHeaders, body: JSON.stringify({ requestId: rejected.requestId }) });
  assert.equal((await (await rejectedCall).json()).result.structuredContent.status, 'rejected');
  api.bridge.dispose();
  console.log(`Pairing state before restart: marker=${!!api.context.globalState.get('devforge.autoStartPairedBridge')}; key-present=${!!(await api.context.secrets.get('devforge.localPairingKey'))}`);
  console.log('PASS: VS Code activation, native reference provider, review/save and authenticated extension-host MCP');
};
