import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CapabilityService } from '../packages/capabilities/service.js';
import { registerTools } from '../packages/mcp-server/tools.js';
import { MemoryAdapter } from './memory-adapter.js';

test('real MCP SDK initialize, tools/list, preview, apply, and unsupported result', async () => {
  const adapter = new MemoryAdapter(), server = new McpServer({ name: 'devforge-test', version: '0.1.0' });
  registerTools(server, new CapabilityService(adapter));
  const client = new Client({ name: 'conformance', version: '1.0.0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await Promise.all([server.connect(a), client.connect(b)]);
    assert.equal((await client.listTools()).tools.length, 1);
    const call = async (request: unknown) => client.callTool({ name: 'devforge_ide', arguments: { request } });
    const preview = await call({ operation: 'text.replace.preview', uri: 'file:///workspace/a.ts', literal: 'café', replacement: 'item' });
    const result = preview.structuredContent as Record<string, unknown>;
    assert.equal(result.status, 'preview');
    assert.equal((await call({ operation: 'edit.apply', changeId: result.changeId })).isError, false);
    assert.equal(adapter.text, 'const item = 1; item;');
    assert.equal((await call({ operation: 'workspace.move', uri: 'file:///workspace/a.ts', target: 'file:///workspace/b.ts' })).isError, true);
  } finally { await client.close(); await server.close(); }
});
