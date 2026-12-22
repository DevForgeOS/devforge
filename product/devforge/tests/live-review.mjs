// Interactive real-IDE smoke test: use the review panel, then press Enter here.
import assert from 'node:assert/strict';
import { createInterface } from 'node:readline/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const { DEVFORGE_MCP_TOKEN: token, DEVFORGE_TEST_URI: uri } = process.env;
if (!token || !uri) throw new Error('Set DEVFORGE_MCP_TOKEN and DEVFORGE_TEST_URI to the loaded fixture URI');
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const client = new Client({ name: 'devforge-visual-review-smoke', version: '0.1.0' });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(process.env.DEVFORGE_TEST_URL ?? 'http://127.0.0.1:3137/mcp'), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const tools = (await client.listTools()).tools.filter(tool => tool.name.startsWith('devforge_ide_'));
  assert.equal(tools.length, 1, 'Open exactly one IDE window');
  const call = async request => {
    const response = await client.callTool({ name: tools[0].name, arguments: { request } }, undefined, { timeout: 310000 });
    const result = JSON.parse(response.content.find(part => part.type === 'text').text);
    console.log(JSON.stringify({ stage: request.operation, result })); return result;
  };
  const preview = await call({ operation: 'text.replace.preview', uri, literal: 'hello DevForge', replacement: 'hello visual review' });
  assert.equal(preview.status, 'preview'); assert.equal(preview.editCount, 1);
  await terminal.question('Review the before/after, try the help modal, and click Approve and apply. Then press Enter here.\n');
  assert.equal((await call({ operation: 'text.search', uri, literal: 'hello visual review' })).total, 1);
  const rejected = await call({ operation: 'text.replace.preview', uri, literal: 'hello visual review', replacement: 'should not apply' });
  assert.equal(rejected.status, 'preview');
  await terminal.question('Click Reject change in the review panel. Then press Enter here.\n');
  assert.equal((await call({ operation: 'edit.apply', changeId: rejected.changeId })).code, 'unknown_change');
  console.log('PASS: live UI-initiated approval, native edit verification, rejection and invalidated plan');
} finally { terminal.close(); await client.close(); }
