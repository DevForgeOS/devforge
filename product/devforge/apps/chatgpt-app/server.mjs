import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerAppTool, registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

const URI = 'ui://devforge/draft-review.html';
export function createServer() {
  const server = new McpServer({ name: 'devforge-draft-review-example', version: '0.1.0' });
  registerAppTool(server, 'review_draft', {
    title: 'Review a plan or ADR',
    description: 'Show a supplied draft for the user to read and edit. This example does not read or save files. User submissions are shared with the host as context only after an explicit click.',
    inputSchema: z.object({ title: z.string().min(1).max(200), draft: z.string().max(20000) }).strict(),
    _meta: { ui: { resourceUri: URI } }
  }, async ({ title, draft }) => ({ content: [{ type: 'text', text: 'Draft ready for local review; no file was saved.' }], structuredContent: { title, draft } }));
  registerAppResource(server, 'DevForge draft review', URI, {}, async () => ({ contents: [{ uri: URI, mimeType: RESOURCE_MIME_TYPE, text: await readFile(new URL('./dist/review.html', import.meta.url), 'utf8') }] }));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await createServer().connect(new StdioServerTransport());
}
