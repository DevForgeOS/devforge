// Run manually against the local IDE with the fixture open; approve each IDE dialog.
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const token = process.env.DEVFORGE_MCP_TOKEN;
const uri = process.env.DEVFORGE_TEST_URI;
if (!token || !uri) throw new Error('Set DEVFORGE_MCP_TOKEN and DEVFORGE_TEST_URI to the loaded fixture URI');
const client = new Client({ name: 'devforge-live-smoke', version: '0.1.0' });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(process.env.DEVFORGE_TEST_URL ?? 'http://127.0.0.1:3137/mcp'), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } }
  }));
  const tools = (await client.listTools()).tools.filter(t => t.name.startsWith('devforge_ide_'));
  assert.equal(tools.length, 1, 'Open exactly one IDE window');
  console.log(JSON.stringify({ stage: 'connected', tool: tools[0].name }));
  const call = async request => {
    const response = await client.callTool({ name: tools[0].name, arguments: { request } });
    const result = JSON.parse(response.content.find(c => c.type === 'text').text);
    console.log(JSON.stringify({ stage: request.operation, result }));
    return result;
  };
  assert.equal((await call({ operation: 'capabilities', uri })).status, 'ok');
  const preview = await call({ operation: 'text.replace.preview', uri, literal: 'hello DevForge', replacement: 'hello MCP' });
  assert.equal(preview.status, 'preview'); assert.equal(preview.editCount, 1);
  assert.equal((await call({ operation: 'edit.apply', changeId: preview.changeId })).status, 'applied');
  assert.equal((await call({ operation: 'text.search', uri, literal: 'hello MCP' })).total, 1);
  assert.equal((await call({ operation: 'code.diagnostics', uri })).status, 'ok');
  assert.equal((await call({ operation: 'workspace.move', uri, target: uri + '.moved' })).code, 'unsupported');
  console.log('PASS: live Theia MCP preview/apply/search/diagnostics/unsupported');
} finally { await client.close(); }
