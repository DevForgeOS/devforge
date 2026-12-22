// Manual real-IDE smoke test. Open the fixture workspace and trust it first.
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const token = process.env.DEVFORGE_MCP_TOKEN;
if (!token) throw new Error('Set DEVFORGE_MCP_TOKEN to the local IDE token');
const client = new Client({ name: 'devforge-learning-smoke', version: '0.1.0' });
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(process.env.DEVFORGE_TEST_URL ?? 'http://127.0.0.1:3139/mcp'), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const tools = (await client.listTools()).tools.filter(item => item.name.startsWith('devforge_learning_'));
  assert.equal(tools.length, 1, 'Open exactly one IDE window');
  const call = async args => {
    const result = await client.callTool({ name: tools[0].name, arguments: args }, undefined, { timeout: 300000 });
    const response = JSON.parse(result.content.find(item => item.type === 'text').text);
    console.log(JSON.stringify(response)); return response;
  };
  assert.equal((await call({ action: 'list' })).interactions.length, 8);
  assert.equal((await call({ action: 'show', requestId: crypto.randomUUID(), interactionId: 'tooltip.preview' })).status, 'unsupported');
  assert.equal((await call({ action: 'show', requestId: crypto.randomUUID(), interactionId: 'guided.review-change' })).status, 'unsupported');
  console.log('Select Got it in the KnowledgeDrop, then Close in the DidYouKnow modal.');
  assert.equal((await call({ action: 'show', requestId: crypto.randomUUID(), interactionId: 'knowledge-drop.find-replace' })).status, 'completed');
  assert.equal((await call({ action: 'show', requestId: crypto.randomUUID(), interactionId: 'did-you-know.undo' })).status, 'dismissed');
  console.log('PASS: catalog, unsupported capabilities and both learning modal outcomes');
} finally { await client.close(); }
