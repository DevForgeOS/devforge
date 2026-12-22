import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { McpBridge, type BridgeHost } from '../apps/vscode-extension/src/mcp-bridge.js';

test('local bridge accepts real MCP clients, rejects unauthenticated access, and supports reconnects', async () => {
  let lastQuery = '';
  let nativeAvailable = false;
  let nativeRequests = 0;
  let guide: { query: string; replacement?: string } | undefined;
  const host: BridgeHost = {
    async nativeSearchReviewAvailable() { return nativeAvailable; },
    async requestNativeSearchReview() { nativeRequests++; return { status: 'awaiting_review', files: 1, matches: 1 }; },
    async startStandaloneGuide() { return { requestId: '36bd17da-8167-490c-9ce1-cb048fbda8ad', status: 'accepted' }; },
    standaloneGuideStatus(requestId) { return { requestId, status: 'active' }; },
    async openExperience() {},
    async showLearning() {},
    async showSearchGuide(query, replacement) { guide = { query, replacement }; },
    async searchInWorkspace(query) { lastQuery = query; return { status: 'shown' }; },
    async reviewDocument() { return { status: 'cancelled', changed: false }; },
    async reviewWorkspaceFile(filePath) { return { status: filePath === 'docs/plan.md' ? 'saved' : 'cancelled', changed: true }; },
    async listReviewDocuments() { return { workspace: 'project', files: ['docs/plan.md'], truncated: false }; },
    async references() { return [{ uri: 'file:///fixture/a.ts', line: 1, character: 2 }]; }
  };
  const bridge = new McpBridge(host); await bridge.start();
  const config = bridge.config;
  try {
    assert.equal((await fetch(config.url, { method: 'POST', body: '{}' })).status, 403);
    assert.equal((await fetch(config.url, { method: 'POST', headers: { ...config.headers, Origin: 'https://example.com' }, body: '{}' })).status, 403);
    for (let i = 0; i < 2; i++) {
      const client = new Client({ name: `bridge-test-${i}`, version: '1' });
      try {
        await client.connect(new StreamableHTTPClientTransport(new URL(config.url), { requestInit: { headers: config.headers } }));
        const tools = (await client.listTools()).tools;
        assert.ok(tools.some(tool => tool.name === 'ui_present_document'));
        assert.ok(tools.some(tool => tool.name === 'ui_review_adr'));
        assert.ok(tools.some(tool => tool.name === 'ide_find_replace'));
        assert.ok(tools.some(tool => tool.name === 'ide_preview_workspace_replace'));
        const absentReplace = await client.callTool({ name: 'ide_preview_workspace_replace', arguments: { query: 'a', replacement: 'b' } });
        assert.equal((absentReplace.structuredContent as { status: string }).status, 'unsupported');
        assert.ok(tools.some(tool => tool.name === 'ide_guide_find_replace'));
        assert.ok(tools.some(tool => tool.name === 'ide_review_workspace_file'));
        assert.ok(tools.some(tool => tool.name === 'ide_execute_intent'));
        assert.ok(tools.some(tool => tool.name === 'ide_select_model'));
        const selection = await client.callTool({ name: 'ide_select_model', arguments: { request: {
          profiles: [{ id: 'local', provider: 'example', available: true, runsLocally: true, supportsTools: true, inputModalities: ['text'], contextWindowTokens: 8000, priority: 1 }],
          requirements: { inputModalities: ['text'], minContextTokens: 1000, localOnly: true, requireTools: true }, preference: 'priority'
        } } });
        assert.equal((selection.structuredContent as { status: string; model: string }).model, 'local');
        guide = undefined;
        const plan = await client.callTool({ name: 'ide_route_intent', arguments: { request: { intent: 'find_replace', query: 'alpha', replacement: 'beta' } } });
        assert.equal((plan.structuredContent as { status: string }).status, 'ready');
        assert.equal(guide, undefined, 'Routing alone does not present the guide');
        const routed = await client.callTool({ name: 'ide_execute_intent', arguments: { request: { intent: 'find_replace', query: 'alpha', replacement: 'beta' } } });
        assert.deepEqual(routed.structuredContent, { status: 'requested', route: 'ide_find_replace', results: 'unavailable', replacement: 'not_applied', nativeReview: 'unavailable' });
        assert.equal(lastQuery, 'alpha');
        assert.equal(guide, undefined, 'Native search does not force the custom guide');

        const noNative = await client.callTool({ name: 'ide_capabilities', arguments: {} });
        assert.ok(!(noNative.structuredContent as { operations: string[] }).operations.includes('ide_native_search_review'));
        assert.ok(!(noNative.structuredContent as { operations: string[] }).operations.includes('ide_preview_workspace_replace'));
        nativeAvailable = true;
        const capabilities = await client.callTool({ name: 'ide_capabilities', arguments: {} });
        assert.ok((capabilities.structuredContent as { operations: string[] }).operations.includes('ide_native_search_review'));
        const nativePlan = await client.callTool({ name: 'ide_route_intent', arguments: { request: { intent: 'find_replace', query: 'alpha', replacement: 'beta' } } });
        assert.equal((nativePlan.structuredContent as { tool: string }).tool, 'ide_native_search_review');
        const beforeNative = nativeRequests;
        const nativeRun = await client.callTool({ name: 'ide_execute_intent', arguments: { request: { intent: 'find_replace', query: 'alpha', replacement: 'beta' } } });
        assert.equal((nativeRun.structuredContent as { route: string }).route, 'ide_native_search_review');
        assert.equal(nativeRequests, beforeNative + 1);
        nativeAvailable = false;

        const unsupported = await client.callTool({ name: 'ide_execute_intent', arguments: { request: { intent: 'semantic_rename', path: 'src/a.ts', line: 0, character: 0, newName: 'beta' } } });
        assert.equal((unsupported.structuredContent as { status: string }).status, 'unsupported');
        const listing = await client.callTool({ name: 'ide_list_review_documents', arguments: {} });
        assert.deepEqual(listing.structuredContent, { status: 'ok', workspace: 'project', files: ['docs/plan.md'], truncated: false });
        const document = await client.callTool({ name: 'ide_review_workspace_file', arguments: { path: 'docs/plan.md', purpose: 'Review the plan' } });
        assert.deepEqual(document.structuredContent, { status: 'saved', changed: true });
        lastQuery = '';
        const guided = await client.callTool({ name: 'ide_guide_find_replace', arguments: { query: 'alpha', replacement: 'beta' } });
        assert.deepEqual(guided.structuredContent, { status: 'requested' });
        assert.deepEqual(guide, { query: 'alpha', replacement: 'beta' });
        assert.equal(lastQuery, '', 'Requesting a guide does not open or execute a search');
        const response = await client.callTool({ name: 'ide_find_replace', arguments: { query: 'alpha', replacement: 'beta' } });
        assert.equal((response.structuredContent as { status: string }).status, 'requested');
        assert.equal(lastQuery, 'alpha');
      } finally { await client.close(); }
    }
    bridge.dispose(); await bridge.start();
    assert.notEqual(bridge.config.headers.Authorization, config.headers.Authorization, 'Restart rotates the token');
    assert.equal((await fetch(bridge.config.url, { method: 'POST', headers: config.headers, body: '{}' })).status, 403);
  } finally { bridge.dispose(); }
});
