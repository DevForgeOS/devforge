import { z } from 'zod';

// These are explicit, structured intents: the router does not infer meaning
// from arbitrary prose and never executes a tool or grants permission.
export const intentSchema = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('review_document'), path: z.string().min(1).max(4096), workspace: z.string().min(1).max(255).optional(), purpose: z.string().max(500).optional() }).strict(),
  z.object({ intent: z.literal('learn'), interactionId: z.enum(['did-you-know.undo', 'did-you-know.semantic-rename', 'knowledge-drop.find-replace', 'knowledge-drop.review-document']) }).strict(),
  z.object({ intent: z.literal('find_replace'), query: z.string().min(1).max(1000), replacement: z.string().max(1000).optional(), scope: z.string().min(1).max(1000).optional() }).strict(),
  z.object({ intent: z.literal('semantic_rename'), path: z.string().min(1).max(4096), line: z.number().int().min(0), character: z.number().int().min(0), newName: z.string().min(1).max(256) }).strict(),
  z.object({ intent: z.literal('move_file'), path: z.string().min(1).max(4096), destination: z.string().min(1).max(4096) }).strict()
]);
export type SemanticIntent = z.infer<typeof intentSchema>;
type ExecutableIntent = Extract<SemanticIntent, { intent: 'review_document' | 'learn' | 'find_replace' }>;
export type ReadyRoute =
  | { status: 'ready'; intent: 'review_document'; tool: 'ide_review_workspace_file'; arguments: Omit<Extract<ExecutableIntent, { intent: 'review_document' }>, 'intent'> }
  | { status: 'ready'; intent: 'learn'; tool: 'ide_show_learning'; arguments: Omit<Extract<ExecutableIntent, { intent: 'learn' }>, 'intent'> }
  | { status: 'ready'; intent: 'find_replace'; tool: 'ide_find_replace' | 'ide_native_search_review'; arguments: Omit<Extract<ExecutableIntent, { intent: 'find_replace' }>, 'intent'> };
export type RouteResult = ReadyRoute
  | { status: 'unsupported'; intent: SemanticIntent['intent']; required: string; reason: string }
  | { status: 'invalid_request'; reason: string };

/** Route only to an advertised host capability; actual authorization remains with the host. */
export function routeIntent(input: unknown, available: ReadonlySet<string>): RouteResult {
  const parsed = intentSchema.safeParse(input);
  if (!parsed.success) return { status: 'invalid_request', reason: 'Intent does not match the supported contract.' };
  const { intent, ...args } = parsed.data;
  if (intent === 'semantic_rename') return { status: 'unsupported', intent, required: 'semantic_rename_apply', reason: 'A semantic rename route is not implemented; literal replacement is not a substitute.' };
  if (intent === 'move_file') return { status: 'unsupported', intent, required: 'workspace_move_with_imports', reason: 'An import-aware move route is not implemented; a raw file move is not a substitute.' };
  const tool = intent === 'review_document' ? 'ide_review_workspace_file' : intent === 'learn' ? 'ide_show_learning' : parsed.data.intent === 'find_replace' && parsed.data.replacement !== undefined && available.has('ide_native_search_review') ? 'ide_native_search_review' : 'ide_find_replace';
  if (!available.has(tool)) return { status: 'unsupported', intent, required: tool, reason: 'The active host does not advertise the required capability.' };
  // The discriminated cases above select the only possible matching argument shape.
  return { status: 'ready', intent, tool, arguments: args } as ReadyRoute;
}
