import * as http from 'node:http';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { intentSchema, routeIntent } from '../../../packages/capabilities/router.js';
import { modelRouteSchema, routeModel } from '../../../packages/capabilities/model-router.js';
import { documentSignalSchema } from '../../../packages/interaction/document-signal.js';
import { measurementsApp, measurementsUri } from './devtools/measurements-app.js';
declare const DEVFORGE_INTERNAL: boolean;
// Unbundled tests provide a host explicitly; release bundles replace the flag.

async function routableTools(host: BridgeHost): Promise<Set<string>> {
  const tools = new Set(['ide_review_workspace_file', 'ide_show_learning', 'ide_find_replace']);
  if (host.requestNativeSearchReview && await host.nativeSearchReviewAvailable?.()) tools.add('ide_native_search_review');
  return tools;
}
// Explicit allowlist prevents an arbitrary caller from putting sensitive text
// into the local developer history as a fabricated tool name.
const DIAGNOSTIC_TOOL_NAMES = new Set([
  'ide_preview_workspace_replace', 'ide_workspace_replace_status', 'ide_native_search_review', 'ide_native_search_status',
  'ide_open_assisted_search', 'ide_native_search_active', 'ide_wait_native_search_review', 'ide_native_search_evidence', 'ide_native_search_submit_review',
  'ui_present_document', 'ui_review_adr', 'ui_review_plan', 'ui_review_instruction', 'ui_review_workspace_document', 'ui_start_guidance', 'ui_guidance_status',
  'ide_capabilities', 'ide_select_model', 'ide_route_intent', 'ide_execute_intent', 'ide_show', 'ide_show_learning', 'ide_find_replace', 'ide_guide_find_replace',
  'ide_review_document', 'ide_review_workspace_file', 'ide_list_review_documents', 'ide_references', 'ide_definitions', 'ide_diagnostics', 'ide_open_developer_diagnostics', 'ide_developer_measurements', 'ide_developer_diagnostic_events'
]);

/** Host boundary is independent of the MCP transport and model provider. */
export interface BridgeHost {
  openDeveloperDiagnostics?(): Promise<Record<string, unknown>>;
  internalDiagnosticsEnabled?(): boolean;
  diagnosticRecordingEnabled?(): boolean;
  developerMeasurements?(): Record<string, unknown>;
  developerDiagnosticEvents?(limit: number, offset: number): Promise<Record<string, unknown>>;
  recordBridgeEvent?(runId: string, phase: string, outcome: string, started: number, elapsedMs?: number): void;
  projectIdentity?(): { name: string } | undefined;
  requestWorkspaceReplace?(query: string, replacement: string, scope?: string): Promise<Record<string, unknown>>;
  requestNativeSearchReview?(query: string, replacement: string, scope?: string): Promise<Record<string, unknown>>;
  nativeSearchReviewStatus?(id: string): Record<string, unknown>;
  nativeSearchEvidence?(id: string, revision: string, offset: number, limit: number): Promise<Record<string, unknown>>;
  submitNativeSearchReview?(id: string, revision: string, verdict: 'reviewed' | 'concerns', findings: string[]): Promise<Record<string, unknown>>;
  nativeSearchReviewAvailable?(): Promise<boolean>;
  openAssistedNativeSearch?(query?: string, replacement?: string, scope?: string): Promise<Record<string, unknown>>;
  activeNativeSearchForAssistant?(): Record<string, unknown>;
  waitForNativeSearchForAssistant?(timeoutMs: number): Promise<Record<string, unknown>>;
  workspaceReplaceStatus?(id: string): Record<string, unknown>;
  reviewInstruction?(kind: 'rule' | 'memory' | 'plan' | 'adr', title: string, content: string, workspace?: string, correlationId?: string): Promise<{ status: string; changed?: boolean; message?: string; content?: string }>;
  reviewStandaloneWorkspaceFile?(filePath: string, workspace?: string, purpose?: string): Promise<{ status: string; changed?: boolean; uri?: string; version?: number; message?: string }>;
  startStandaloneGuide(query: string, replacement?: string): Promise<Record<string, unknown>>;
  standaloneGuideStatus(requestId: string): Record<string, unknown>;
  openExperience(): Promise<void>;
  showLearning(interactionId: string): Promise<void>;
  showSearchGuide(query: string, replacement?: string): Promise<void>;
  reviewDocument(uri: string, purpose?: string): Promise<{ status: string; changed?: boolean; uri?: string; version?: number }>;
  reviewWorkspaceFile(filePath: string, workspace?: string, purpose?: string): Promise<{ status: string; changed?: boolean; uri?: string; version?: number }>;
  listReviewDocuments(workspace?: string): Promise<{ workspace: string; files: string[]; truncated: boolean }>;
  searchInWorkspace(query: string, replacement?: string, scope?: string): Promise<{ status: 'shown' }>;
  references(uri: string, line: number, character: number): Promise<{ uri: string; line: number; character: number }[]>;
  definitions?(uri: string, line: number, character: number): Promise<{ uri: string; line: number; character: number }[]>;
  getFileDiagnostics?(uri: string): Promise<{ line: number; character: number; severity: number; message: string }[]>;
}

type ToolResult = Record<string, unknown>;
function encodeResult(value: ToolResult) { return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value, isError: value.status === 'error' }; }
export function nativeFailure(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (message === 'The review window could not be focused.' || message === 'VS Code could not open a separate review window.') return 'review_window_unavailable';
  if (message === 'Search settings changed or restrict the project. Adjust them in VS Code and start the review again.') return 'search_settings_changed';
  if (message === 'Open one trusted local project.' || message === 'The project changed.') return 'workspace_unavailable';
  if (message === 'The selected search result changed. Search again before replacing.') return 'native_search_changed';
  const status = /^Native search review unavailable: ([a-z_]+)\.$/.exec(message)?.[1];
  if (status && ['too_large', 'incomplete', 'unsupported', 'not_ready', 'changed'].includes(status)) return `native_search_${status}`;
  if (message.startsWith('Native search review unavailable:')) return 'native_search_unavailable';
  return 'unavailable';
}
function createMcp(host: BridgeHost, observeResult?: (value: ToolResult) => void): McpServer {
  const result = (value: ToolResult) => { try { observeResult?.(value); } catch { /* Diagnostics never change tool behavior. */ } return encodeResult(value); };
  const server = new McpServer({ name: 'devforge-ide', version: '0.1.0' });
  if ((typeof DEVFORGE_INTERNAL === 'undefined' || DEVFORGE_INTERNAL) && host.internalDiagnosticsEnabled?.() && host.developerDiagnosticEvents) {
    server.registerTool('ide_developer_diagnostic_events', { description: 'Read bounded internal editor and assistant relay diagnostic metadata, newest first. Includes correlation IDs, timing, outcomes and byte counts; excludes prompts, code and paths. SQLite retains at most 200 events. Model tokens and costs are not collected.', inputSchema: z.object({ limit: z.number().int().min(1).max(50).default(20), offset: z.number().int().min(0).max(199).default(0) }).strict() }, async ({ limit, offset }) => {
      try { return result(await host.developerDiagnosticEvents!(limit, offset)); } catch { return result({ status: 'error', code: 'unavailable' }); }
    });
  }
  if ((typeof DEVFORGE_INTERNAL === 'undefined' || DEVFORGE_INTERNAL) && host.openDeveloperDiagnostics && host.developerMeasurements) {
    server.registerResource('devforge-measurements', measurementsUri, { mimeType: 'text/html;profile=mcp-app' }, async () => ({ contents: [{ uri: measurementsUri, mimeType: 'text/html;profile=mcp-app', text: measurementsApp, _meta: { ui: { prefersBorder: true } } }] }));
    server.registerTool('ide_developer_measurements', { description: 'Show a snapshot of the internal DevForge editor bridge measurements. No source code or paths are shared. Refresh for current values.', inputSchema: z.object({}).strict(), _meta: { ui: { resourceUri: measurementsUri } } }, async () => result(host.developerMeasurements!()));
  }
  if ((typeof DEVFORGE_INTERNAL === 'undefined' || DEVFORGE_INTERNAL) && host.openDeveloperDiagnostics) server.registerTool('ide_open_developer_diagnostics', { description: 'Open the local internal-build DevForge measurements window. Does not inspect or edit project files.', inputSchema: z.object({}).strict() }, async () => {
    try { return result(await host.openDeveloperDiagnostics!()); } catch { return result({ status: 'error', code: 'diagnostics_window_unavailable' }); }
  });
  server.registerTool('ide_preview_workspace_replace', { description: 'Optional DevForge custom literal replacement preview. This scans files separately and does not share all native VS Code search semantics. For native Find and Replace use ide_find_replace. The local user reviews before any apply; no files change on this call.', inputSchema: z.object({ query: z.string().min(1).max(1000), replacement: z.string().max(1000), scope: z.string().max(1000).optional() }).strict() }, async ({ query, replacement, scope }) => {
    if (!host.requestWorkspaceReplace) return result({ status: 'unsupported' });
    try { return result(await host.requestWorkspaceReplace(query, replacement, scope)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ide_workspace_replace_status', { description: 'Get the compact status or outcome for a replacement request ID; no source contents are returned.', inputSchema: z.object({ requestId: z.string().uuid() }).strict() }, async ({ requestId }) => result(host.workspaceReplaceStatus?.(requestId) ?? { status: 'unsupported' }));
  server.registerTool('ide_native_search_review', { description: 'Open VS Code native Find and Replace and a separate review window sourced from the native search tree. Requires the DevForge native-search workbench integration. The local user confirms any replacement; the call never edits.', inputSchema: z.object({ query: z.string().min(1).max(1000), replacement: z.string().max(1000), scope: z.string().max(1000).optional() }).strict() }, async ({ query, replacement, scope }) => {
    if (!host.requestNativeSearchReview) return result({ status: 'unsupported' });
    try { return result(await host.requestNativeSearchReview(query, replacement, scope)); } catch (error) { return result({ status: 'error', code: nativeFailure(error), message: 'Native search review could not be opened safely.' }); }
  });
  server.registerTool('ide_native_search_status', { description: 'Get the current local decision or native replacement status for a native search review. No source contents are returned.', inputSchema: z.object({ requestId: z.string().uuid() }).strict() }, async ({ requestId }) => result(host.nativeSearchReviewStatus?.(requestId) ?? { status: 'unsupported' }));
  server.registerTool('ide_open_assisted_search', { description: 'Open native VS Code Find and Replace and a separate DevForge guide for the user to enter or review search values. Optional values prefill the guide. The guide starts the native dry run; it never edits files. Use ide_wait_native_search_review to discover the review.', inputSchema: z.object({ query: z.string().max(1000).optional(), replacement: z.string().max(1000).optional(), scope: z.string().max(1000).optional() }).strict() }, async ({ query, replacement, scope }) => {
    if (!host.openAssistedNativeSearch) return result({ status: 'unsupported' });
    try { return result(await host.openAssistedNativeSearch(query, replacement, scope)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ide_native_search_active', { description: 'Discover an active native replacement review started by the user, get its compact file and match counts and request an advisory assistant audit. No source or paths are shared by this call; evidence requires local permission.', inputSchema: z.object({}).strict() }, async () => result(host.activeNativeSearchForAssistant?.() ?? { status: 'unsupported' }));
  server.registerTool('ide_wait_native_search_review', { description: 'Wait locally for the user to open a native search review, then return its compact counts and request an advisory audit. The bounded wait uses no model turns. Source evidence still requires local permission.', inputSchema: z.object({ timeoutMs: z.number().int().min(1000).max(55000).default(25000) }).strict() }, async ({ timeoutMs }) => {
    if (!host.waitForNativeSearchForAssistant) return result({ status: 'unsupported' });
    try { return result(await host.waitForNativeSearchForAssistant(timeoutMs)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ide_native_search_evidence', { description: 'Request a bounded page of proposed native search changes for an assistant review. The local user must first consent to sharing matching code and paths. Read all pages before reporting a review; a truncated page is not complete evidence. Never applies changes.', inputSchema: z.object({ requestId: z.string().uuid(), revision: z.string().uuid(), offset: z.number().int().min(0).default(0), limit: z.number().int().min(1).max(20).default(20) }).strict() }, async ({ requestId, revision, offset, limit }) => {
    if (!host.nativeSearchEvidence) return result({ status: 'unsupported' });
    try { return result(await host.nativeSearchEvidence(requestId, revision, offset, limit)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ide_native_search_submit_review', { description: 'Report an assistant review or specific concerns for the same complete, locally shared preview revision. This is advisory and never authorizes or applies changes.', inputSchema: z.object({ requestId: z.string().uuid(), revision: z.string().uuid(), verdict: z.enum(['reviewed', 'concerns']), findings: z.array(z.string().min(1).max(300)).max(10) }).strict() }, async ({ requestId, revision, verdict, findings }) => {
    if (!host.submitNativeSearchReview) return result({ status: 'unsupported' });
    try { return result(await host.submitNativeSearchReview(requestId, revision, verdict, findings)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ui_present_document', { description: 'Present a versioned plan or ADR proposal to the local user. Returns a correlated decision and edited text only when changed. No file is written and execution is not authorized.', inputSchema: z.object({ signal: documentSignalSchema }).strict() }, async ({ signal }) => {
    if (!host.reviewInstruction) return result({ status: 'unsupported', requestId: signal.requestId });
    try { return result({ ...await host.reviewInstruction(signal.kind, signal.title, signal.content, signal.workspace, signal.requestId), requestId: signal.requestId }); }
    catch { return result({ status: 'error', code: 'unavailable', requestId: signal.requestId }); }
  });
  server.registerTool('ui_review_adr', { description: 'Present a proposed architecture decision record in the separate DevForge window for the user to review, edit, approve or reject. Send bounded Markdown. Returns changed text when edited. Does not write a file or authorize execution.', inputSchema: z.object({ title: z.string().min(1).max(200), content: z.string().min(1).max(20000), workspace: z.string().min(1).max(255).optional() }).strict() }, async ({ title, content, workspace }) => {
    if (!host.reviewInstruction) return result({ status: 'unsupported' });
    try { return result(await host.reviewInstruction('adr', title, content, workspace)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ui_review_plan', { description: 'Present a proposed plan for the user to read, navigate, edit, approve or reject in the separate DevForge window. Send bounded Markdown text. Returns edited text only when changed. Approval does not write a file or authorize execution.', inputSchema: z.object({ title: z.string().min(1).max(200), content: z.string().min(1).max(20000), workspace: z.string().min(1).max(255).optional() }).strict() }, async ({ title, content, workspace }) => {
    if (!host.reviewInstruction) return result({ status: 'unsupported' });
    try { return result(await host.reviewInstruction('plan', title, content, workspace)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ui_review_instruction', { description: 'Ask the user to review and explicitly approve or reject proposed rule or memory text for a workspace. Approval returns a decision and edited text only if changed; it does not create a file or grant future access.', inputSchema: z.object({ kind: z.enum(['rule', 'memory']), title: z.string().min(1).max(200), content: z.string().min(1).max(20000), workspace: z.string().min(1).max(255).optional() }).strict() }, async ({ kind, title, content, workspace }) => {
    if (!host.reviewInstruction) return result({ status: 'unsupported' });
    try { return result(await host.reviewInstruction(kind, title, content, workspace)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ui_review_workspace_document', { description: 'Bring an existing workspace-relative plan, ADR or other document into the separate DevForge review window. Waits for the developer to save or cancel; returns a compact outcome. Never saves without the local user.', inputSchema: z.object({ path: z.string().min(1).max(4096), workspace: z.string().min(1).max(255).optional(), purpose: z.string().max(500).optional() }).strict() }, async ({ path, workspace, purpose }) => {
    if (!host.reviewStandaloneWorkspaceFile) return result({ status: 'unsupported' });
    try { return result(await host.reviewStandaloneWorkspaceFile(path, workspace, purpose)); }
    catch { return result({ status: 'error', code: 'unavailable', message: 'Document is unavailable or outside the selected workspace.' }); }
  });
  server.registerTool('ui_start_guidance', { description: 'Request a separate local guided Find and Replace window. Returns a requestId and accepted/queued status; use ui_guidance_status for the actual outcome. No replacement is applied.', inputSchema: z.object({ query: z.string().min(1).max(1000), replacement: z.string().max(1000).optional() }).strict() }, async ({ query, replacement }) => {
    try { return result(await host.startStandaloneGuide(query, replacement)); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ui_guidance_status', { description: 'Get the compact, correlated status of a standalone guided experience. Completed means the user finished the guide, not that files were changed.', inputSchema: z.object({ requestId: z.string().uuid() }).strict() }, async ({ requestId }) => result(host.standaloneGuideStatus(requestId)));
  server.registerTool('ide_capabilities', { description: 'Discover the currently implemented DevForge IDE operations. Language operations depend on the active VS Code providers.', inputSchema: z.object({}).strict() }, async () => {
    const nativeReview = !!host.requestNativeSearchReview && (await host.nativeSearchReviewAvailable?.() ?? false);
    return result({ status: 'ok', host: 'vscode-extension', project: host.projectIdentity?.() ?? null, operations: [...(host.requestWorkspaceReplace ? ['ide_preview_workspace_replace'] : []), ...(host.workspaceReplaceStatus ? ['ide_workspace_replace_status'] : []), ...(host.openDeveloperDiagnostics ? ['ide_open_developer_diagnostics'] : []), ...(host.openDeveloperDiagnostics && host.developerMeasurements ? ['ide_developer_measurements'] : []), ...(host.internalDiagnosticsEnabled?.() && host.developerDiagnosticEvents ? ['ide_developer_diagnostic_events'] : []), ...(nativeReview ? [
      ...(host.openAssistedNativeSearch ? ['ide_open_assisted_search'] : []),
      ...(host.activeNativeSearchForAssistant ? ['ide_native_search_active'] : []),
      ...(host.waitForNativeSearchForAssistant ? ['ide_wait_native_search_review'] : []),
      'ide_native_search_review',
      ...(host.nativeSearchReviewStatus ? ['ide_native_search_status'] : []),
      ...(host.nativeSearchEvidence ? ['ide_native_search_evidence'] : []),
      ...(host.submitNativeSearchReview ? ['ide_native_search_submit_review'] : [])
    ] : []), 'ui_present_document', 'ui_review_adr', 'ui_review_plan', 'ui_review_instruction', 'ui_review_workspace_document', 'ui_start_guidance', 'ui_guidance_status', 'ide_show', 'ide_show_learning', 'ide_guide_find_replace', 'ide_find_replace', 'ide_review_document', 'ide_review_workspace_file', 'ide_list_review_documents', 'ide_references', ...(host.definitions ? ['ide_definitions'] : []), ...(host.getFileDiagnostics ? ['ide_diagnostics'] : []), 'ide_route_intent', 'ide_execute_intent', 'ide_select_model'], unsupported: [...(!nativeReview ? ['ide_open_assisted_search', 'ide_native_search_active', 'ide_wait_native_search_review', 'ide_native_search_review'] : []), 'semantic_rename_apply', 'workspace_move_with_imports', 'model_execution'] });
  });
  server.registerTool('ide_select_model', { description: 'Select among caller-supplied model profiles by explicit requirements and preference. Profile facts are not verified; no model is called and no cost or quality savings are guaranteed.', inputSchema: z.object({ request: modelRouteSchema }).strict() }, async ({ request }) => result(routeModel(request)));
  server.registerTool('ide_route_intent', { description: 'Plan a structured DevForge intent using this host’s advertised capabilities. Planning does not open a UI or execute an action.', inputSchema: z.object({ request: intentSchema }).strict() }, async ({ request }) => result(routeIntent(request, await routableTools(host))));
  server.registerTool('ide_execute_intent', { description: 'Route a structured intent to a supported DevForge visual experience. Review waits for the user; other presentations report requested. Never performs unsupported semantic edits.', inputSchema: z.object({ request: intentSchema }).strict() }, async ({ request }) => {
    const route = routeIntent(request, await routableTools(host));
    if (route.status !== 'ready') return result(route);
    try {
      switch (route.intent) {
        case 'review_document': return result({ ...await host.reviewWorkspaceFile(route.arguments.path, route.arguments.workspace, route.arguments.purpose), route: route.tool });
        case 'learn': await host.showLearning(route.arguments.interactionId); return result({ status: 'requested', route: route.tool });
        case 'find_replace':
          if (route.tool === 'ide_native_search_review' && route.arguments.replacement !== undefined && host.requestNativeSearchReview) return result({ ...await host.requestNativeSearchReview(route.arguments.query, route.arguments.replacement, route.arguments.scope), route: route.tool });
          await host.searchInWorkspace(route.arguments.query, route.arguments.replacement, route.arguments.scope); return result({ status: 'requested', route: route.tool, results: 'unavailable', replacement: 'not_applied', nativeReview: 'unavailable' });
      }
    } catch (error) { return result({ status: 'error', code: route.intent === 'find_replace' ? nativeFailure(error) : 'unavailable', route: route.tool }); }
  });
  server.registerTool('ide_show', { description: 'Bring the DevForge experience forward in the active IDE.', inputSchema: z.object({}).strict() }, async () => {
    try { await host.openExperience(); return result({ status: 'shown' }); } catch { return result({ status: 'error', code: 'host_error' }); }
  });
  server.registerTool('ide_show_learning', { description: 'Request a built-in DidYouKnow factoid or KnowledgeDrop in the DevForge interface. Does not execute an IDE action.', inputSchema: z.object({ interactionId: z.enum(['did-you-know.undo', 'did-you-know.semantic-rename', 'knowledge-drop.find-replace', 'knowledge-drop.review-document']) }).strict() }, async ({ interactionId }) => {
    try { await host.showLearning(interactionId); return result({ status: 'requested', interactionId }); } catch { return result({ status: 'error', code: 'unavailable' }); }
  });
  server.registerTool('ide_find_replace', { description: 'Request VS Code native Find and Replace with a case-sensitive literal query, optional replacement, and optional project-relative file or folder. Uses VS Code search and its ignore settings; the user reviews results and decides in VS Code. The request does not edit, grant approval, read results, or verify completion.', inputSchema: z.object({ query: z.string().min(1).max(1000), replacement: z.string().max(1000).optional(), scope: z.string().min(1).max(1000).optional() }).strict() }, async ({ query, replacement, scope }) => {
    try { await host.searchInWorkspace(query, replacement, scope); return result({ status: 'requested', surface: 'vscode_native_search', results: 'unavailable', replacement: 'not_applied' }); } catch { return result({ status: 'error', code: 'unavailable', message: 'The IDE could not open workspace search.' }); }
  });
  server.registerTool('ide_guide_find_replace', { description: 'Present a guided Find and Replace example to the developer. They choose whether to open native search; this request does not replace text or confirm completion.', inputSchema: z.object({ query: z.string().min(1).max(1000), replacement: z.string().max(1000).optional() }).strict() }, async ({ query, replacement }) => {
    try { await host.showSearchGuide(query, replacement); return result({ status: 'requested' }); } catch { return result({ status: 'error', code: 'unavailable', message: 'The search guide could not be presented.' }); }
  });
  server.registerTool('ide_review_document', { description: 'Ask the developer to review, edit, save or cancel a workspace document. Returns a compact user outcome.', inputSchema: z.object({ uri: z.string().min(1).max(4096), purpose: z.string().max(500).optional() }).strict() }, async ({ uri, purpose }) => {
    try { return result(await host.reviewDocument(uri, purpose)); } catch { return result({ status: 'error', code: 'unavailable', message: 'Document review could not be opened.' }); }
  });
  server.registerTool('ide_review_workspace_file', { description: 'Present an existing workspace-relative plan, ADR, or other document for the developer to review, edit and save or cancel. Omit workspace for a single-root workspace. Waits for a compact user outcome; never saves without the developer.', inputSchema: z.object({ path: z.string().min(1).max(4096), workspace: z.string().min(1).max(255).optional(), purpose: z.string().max(500).optional() }).strict() }, async ({ path, workspace, purpose }) => {
    try { return result(await host.reviewWorkspaceFile(path, workspace, purpose)); } catch { return result({ status: 'error', code: 'unavailable', message: 'Document is unavailable or outside the selected workspace.' }); }
  });
  server.registerTool('ide_list_review_documents', { description: 'List up to 50 workspace-relative Markdown and text files to help select a plan or ADR. Omit workspace for a single-root workspace. Results may be truncated and respect editor file exclusions.', inputSchema: z.object({ workspace: z.string().min(1).max(255).optional() }).strict() }, async ({ workspace }) => {
    try { return result({ status: 'ok', ...await host.listReviewDocuments(workspace) }); } catch { return result({ status: 'error', code: 'unavailable', message: 'Workspace is unavailable or ambiguous.' }); }
  });
  server.registerTool('ide_references', { description: 'Use registered IDE language providers to find references at a zero-based UTF-16 position.', inputSchema: z.object({ uri: z.string().min(1).max(4096), line: z.number().int().min(0), character: z.number().int().min(0) }).strict() }, async ({ uri, line, character }) => {
    try { const refs = await host.references(uri, line, character); return result({ status: 'ok', locations: refs.slice(0, 100), returned: Math.min(refs.length, 100), truncated: refs.length > 100 }); } catch { return result({ status: 'error', code: 'unavailable', message: 'Reference provider unavailable or request outside the workspace.' }); }
  });
  server.registerTool('ide_definitions', { description: 'Ask the existing VS Code definition provider for locations within the trusted workspace. Positions are zero-based UTF-16; results are capped at 100.', inputSchema: z.object({ uri: z.string().min(1).max(4096), line: z.number().int().min(0), character: z.number().int().min(0) }).strict() }, async ({ uri, line, character }) => {
    if (!host.definitions) return result({ status: 'unsupported' });
    try { const locations = await host.definitions(uri, line, character); return result({ status: 'ok', locations: locations.slice(0, 100), returned: Math.min(locations.length, 100), truncated: locations.length > 100 }); } catch { return result({ status: 'error', code: 'unavailable', message: 'Definition provider unavailable or request outside the permitted workspace.' }); }
  });
  server.registerTool('ide_diagnostics', { description: 'Read the current VS Code diagnostics for one permitted workspace file. Empty results do not prove a successful build or that analysis has completed.', inputSchema: z.object({ uri: z.string().min(1).max(4096) }).strict() }, async ({ uri }) => {
    if (!host.getFileDiagnostics) return result({ status: 'unsupported' });
    try { const diagnostics = await host.getFileDiagnostics(uri); return result({ status: 'ok', diagnostics: diagnostics.slice(0, 100), returned: Math.min(diagnostics.length, 100), truncated: diagnostics.length > 100 }); } catch { return result({ status: 'error', code: 'unavailable', message: 'Diagnostics unavailable or request outside the permitted workspace.' }); }
  });
  return server;
}

/** Opt-in local MCP endpoint; one protocol instance per request prevents reconnect races. */
export class McpBridge {
  private readonly relayTraces = new Map<string, { tool: string; at: number }>();
  private token = '';
  private server?: http.Server;
  private port?: number;
  private active = 0;
  private completed = 0;
  private starting?: Promise<void>;
  constructor(private readonly host: BridgeHost) {}
  private recordingEnabled(): boolean { return this.host.diagnosticRecordingEnabled?.() ?? this.host.internalDiagnosticsEnabled?.() ?? false; }
  async start(): Promise<void> {
    if (this.server) return;
    if (this.starting) return this.starting;
    this.starting = (async () => {
      const server = http.createServer((req, res) => { void this.handle(req, res); });
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); }); });
      this.token = randomBytes(32).toString('hex');
      this.server = server; this.port = (server.address() as { port: number }).port;
    })();
    try { await this.starting; } finally { this.starting = undefined; }
  }
  get config(): { url: string; headers: { Authorization: string } } {
    if (!this.port) throw new Error('Bridge not started');
    return { url: `http://127.0.0.1:${this.port}/mcp`, headers: { Authorization: `Bearer ${this.token}` } };
  }
  stats(): { running: boolean; activeRequests: number; completedRequests: number } { return { running: !!this.server, activeRequests: this.active, completedRequests: this.completed }; }
  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const auth = Buffer.from(req.headers.authorization ?? ''), expected = Buffer.from(`Bearer ${this.token}`);
    if (req.headers.origin !== undefined || !/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '') || auth.length !== expected.length || !timingSafeEqual(auth, expected)) { res.writeHead(403).end(); return; }
    if (req.method !== 'POST') { res.writeHead(405).end(); return; }
    if (req.url === '/internal/relay-metrics') { await this.receiveRelayMetrics(req, res); return; }
    if (req.url !== '/mcp') { res.writeHead(404).end(); return; }
    if (this.recordingEnabled()) res.setHeader('X-DevForge-Diagnostics', '1');
    if (this.active >= 16) { res.writeHead(429).end(); return; }
    this.active++;
    const candidate = req.headers['x-devforge-trace-id'];
    const traceId = this.recordingEnabled() && typeof candidate === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate) ? candidate : undefined;
    const started = Date.now(), startedMono = performance.now(), runId = traceId ?? randomUUID();
    let tool: string | undefined;
    let resultRecorded = false;
    let responseRecorded = false;
    const elapsed = () => Math.max(0, Math.round(performance.now() - startedMono));
    const recordEvent = (phase: string, outcome: string) => { try { this.host.recordBridgeEvent?.(runId, phase, outcome, started, elapsed()); } catch { /* Diagnostic failures must not affect the bridge. */ } };
    const recordReviewLink = (candidate: unknown) => {
      if (!tool || !['ide_native_search_review', 'ide_native_search_status', 'ide_native_search_active', 'ide_wait_native_search_review', 'ide_native_search_evidence', 'ide_native_search_submit_review'].includes(tool) || typeof candidate !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidate)) return;
      try { const known = this.host.nativeSearchReviewStatus?.(candidate); if (known && known.status !== 'unknown') recordEvent(`MCP link: ${tool}`, `review id ${candidate}`); } catch { /* Never let diagnostics affect a request. */ }
    };
    const recordResponse = (outcome: string) => { if (tool && !responseRecorded) { responseRecorded = true; if (!resultRecorded) recordEvent(`MCP result: ${tool}`, 'unavailable: no structured result observed'); recordEvent(`MCP: ${tool}`, outcome); } };
    res.once('finish', () => recordResponse(`HTTP ${res.statusCode}; transport only`));
    res.once('close', () => { if (!res.writableFinished) recordResponse('response incomplete'); });
    const server = createMcp(this.host, value => {
      if (!tool) return;
      resultRecorded = true;
      const statuses = new Set(['ok', 'error', 'unsupported', 'unavailable', 'workspace_unavailable', 'busy', 'awaiting_user_input', 'awaiting_review', 'timed_out', 'no_active_review', 'changed', 'denied', 'incomplete_evidence', 'invalid_offset', 'findings_required', 'recorded', 'requested', 'shown', 'cancelled', 'applied', 'applied_file', 'applied_match', 'failed', 'verification_failed', 'unknown', 'saved', 'approved', 'not_presented', 'conflict']);
      const reasons = new Set(['native_review_host_unavailable', 'native_search_not_ready', 'native_search_unavailable', 'native_search_too_large', 'native_search_incomplete', 'native_search_unsupported', 'native_search_changed', 'review_window_unavailable', 'diagnostics_window_unavailable', 'search_settings_changed', 'workspace_unavailable', 'unavailable', 'host_error']);
      const status = typeof value.status === 'string' && statuses.has(value.status) ? value.status : 'unrecognized_status';
      const reason = typeof value.reason === 'string' && reasons.has(value.reason) ? value.reason : typeof value.code === 'string' && reasons.has(value.code) ? value.code : undefined;
      const files = Number.isSafeInteger(value.files) && (value.files as number) >= 0 ? `; files ${value.files}` : '';
      const matches = Number.isSafeInteger(value.matches) && (value.matches as number) >= 0 ? `; matches ${value.matches}` : '';
      recordEvent(`MCP result: ${tool}`, `${status}${reason ? `; ${reason}` : ''}${files}${matches}`.slice(0, 100));
      recordReviewLink(value.requestId);
      const structuredBytes = Buffer.byteLength(JSON.stringify(value), 'utf8');
      recordEvent(`MCP payload: ${tool}`, `${structuredBytes} UTF-8 bytes; structured result only`);
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      let size = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const data = Buffer.from(chunk); size += data.length; if (size > 65536) { res.writeHead(413).end(); return; } chunks.push(data); }
      let body: unknown; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { res.writeHead(400).end(); return; }
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        const message = body as { method?: unknown; params?: { name?: unknown; arguments?: { requestId?: unknown } } };
        if (message.method === 'tools/call' && typeof message.params?.name === 'string') {
          tool = DIAGNOSTIC_TOOL_NAMES.has(message.params.name) ? message.params.name : 'unrecognized tool';
            if (traceId && DIAGNOSTIC_TOOL_NAMES.has(tool)) {
              const now = Date.now();
              for (const [id, pending] of this.relayTraces) if (now - pending.at > 600000) this.relayTraces.delete(id);
              while (this.relayTraces.size >= 256) this.relayTraces.delete(this.relayTraces.keys().next().value!);
              this.relayTraces.set(traceId, { tool, at: now });
            }
          recordEvent(`MCP: ${tool}`, 'received');
          recordReviewLink(message.params.arguments?.requestId);
          recordEvent(`MCP payload: ${tool}`, `${size} UTF-8 bytes; request body`);
        }
      }
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch {
      if (!res.headersSent) res.writeHead(500).end();
    } finally { this.active--; this.completed++; await transport.close(); await server.close(); }
  }
  private async receiveRelayMetrics(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!this.recordingEnabled()) { this.relayTraces.clear(); res.writeHead(404).end(); return; }
    try {
      let bytes = 0; const chunks: Buffer[] = [];
      for await (const chunk of req) { const part = Buffer.from(chunk); bytes += part.length; if (bytes > 2048) { res.writeHead(413).end(); return; } chunks.push(part); }
      const schema = z.object({ version: z.literal(1), traceId: z.string().uuid(), tool: z.string().max(100), outcome: z.enum(['http_response', 'transport_error']), elapsedMs: z.number().int().min(0).max(600000), requestBytes: z.number().int().min(0).max(65536), responseBytes: z.number().int().min(0).max(100000000).optional() }).strict();
      const parsed = schema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (!parsed.success) { res.writeHead(400).end(); return; }
      const item = parsed.data, pending = this.relayTraces.get(item.traceId);
      if (!pending || pending.tool !== item.tool || Date.now() - pending.at > 600000) { res.writeHead(409).end(); return; }
      this.relayTraces.delete(item.traceId);
      const started = Date.now() - item.elapsedMs;
      try {
        this.host.recordBridgeEvent?.(item.traceId, `Relay: ${item.tool}`, item.outcome, started, item.elapsedMs);
        this.host.recordBridgeEvent?.(item.traceId, `Relay payload: ${item.tool}`, `${item.requestBytes} UTF-8 bytes; request`, started, item.elapsedMs);
        if (item.responseBytes !== undefined) this.host.recordBridgeEvent?.(item.traceId, `Relay payload: ${item.tool}`, `${item.responseBytes} UTF-8 bytes; full response`, started, item.elapsedMs);
      } catch { /* Measurements never affect the operation. */ }
      res.writeHead(204).end();
    } catch { if (!res.headersSent) res.writeHead(400).end(); }
  }
  dispose(): void { this.relayTraces.clear(); this.server?.closeAllConnections(); this.server?.close(); this.server = undefined; this.port = undefined; this.token = ''; }
}
