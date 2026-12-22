import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { createServer } from './server.mjs';

const server = createServer();
const client = new Client({ name: 'devforge-test', version: '1.0.0' });
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
try {
  const tools = await client.listTools();
  const tool = tools.tools.find(item => item.name === 'review_draft');
  assert.equal(tool._meta.ui.resourceUri, 'ui://devforge/draft-review.html');
  const resource = await client.readResource({ uri: tool._meta.ui.resourceUri });
  assert.equal(resource.contents[0].mimeType, 'text/html;profile=mcp-app');
  assert.match(resource.contents[0].text, /Share reviewed draft/);
  const draft = '# Plan\n\n<script>alert(1)</script>';
  const result = await client.callTool({ name: 'review_draft', arguments: { title: 'Plan', draft } });
  assert.deepEqual(result.structuredContent, { title: 'Plan', draft });
  const invalid = await client.callTool({ name: 'review_draft', arguments: { title: 'x', draft: 'x'.repeat(20001) } });
  assert.equal(invalid.isError, true);
  console.log('PASS: MCP Apps resource discovery, tool data, and bounded draft input');
} finally { await client.close(); await server.close(); }

const processClient = new Client({ name: 'devforge-stdio-test', version: '1.0.0' });
await processClient.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('./server.mjs', import.meta.url))] }));
try {
  const result = await processClient.callTool({ name: 'review_draft', arguments: { title: 'ADR', draft: '# Decision' } });
  assert.equal(result.structuredContent.draft, '# Decision');
  console.log('PASS: local stdio process exposes the review tool');
} finally { await processClient.close(); }
