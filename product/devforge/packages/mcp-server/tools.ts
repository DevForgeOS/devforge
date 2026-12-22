import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { requestSchema, type CapabilityService } from '../capabilities/service.js';

export const toolName = 'devforge_ide';
export const toolDescription = 'Discover IDE capabilities; use native references, diagnostics, literal search, and previewed edits. Call capabilities first. Mutations need a preview and IDE user approval. Unsupported operations never fall back to text or shell.';
export const inputSchema = z.object({ request: requestSchema }).strict();
export const jsonSchema = z.toJSONSchema(inputSchema);
/** Standalone registration for conformance tests and future adapters; Theia owns production transport. */
export function registerTools(server: McpServer, service: CapabilityService): void {
  server.registerTool(toolName, { description: toolDescription, inputSchema }, async ({ request }) => {
    const result = await service.execute(request);
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.status === 'error' };
  });
}
