import { inject, injectable } from '@theia/core/shared/inversify';
import { ConfirmDialog } from '@theia/core/lib/browser/dialogs';
import { CommandContribution, CommandRegistry } from '@theia/core/lib/common/command';
import { WorkspaceTrustService } from '@theia/workspace/lib/browser/workspace-trust-service';
import type { MCPFrontendContribution, ToolProvider } from '@theia/ai-mcp-server/lib/browser/mcp-frontend-contribution.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { getInteraction, interactionCatalog, interactionIds, type InteractionId } from '../../interaction/catalog.js';
import { createLearningContent, type TooltipControl } from '../../interaction/renderer.js';

const name = 'devforge_learning';
const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('list') }).strict(),
  z.object({ action: z.literal('show'), requestId: z.string().uuid(), interactionId: z.enum(interactionIds) }).strict()
]);
const style = `.df-learning {width:min(520px,75vw);line-height:1.55;color:var(--theia-foreground)} .df-learning p{margin:8px 0 16px}.df-learning li{margin:14px 0}.df-learning-source{font-size:12px;color:var(--theia-descriptionForeground);overflow-wrap:anywhere}`;

/** Binds only host-owned anchors; no agent-controlled selectors or commands. */
@injectable()
export class InteractionContribution implements MCPFrontendContribution, CommandContribution {
  @inject(WorkspaceTrustService) private readonly trust!: WorkspaceTrustService;
  private readonly anchors = new Map<string, TooltipControl>();
  private busy = false;
  setAnchor(id: string, control: TooltipControl): void { this.anchors.set(id, control); }
  clearAnchor(id: string, control: TooltipControl): void { if (this.anchors.get(id) === control) this.anchors.delete(id); }

  registerCommands(commands: CommandRegistry): void {
    for (const id of ['did-you-know.undo', 'did-you-know.semantic-rename', 'knowledge-drop.find-replace', 'knowledge-drop.review-document'] as const) {
      const item = getInteraction(id);
      commands.registerCommand({ id: `devforge.learning.${id}`, label: `DevForge: ${item.title}` }, { execute: () => this.show(id) });
    }
  }
  getTools(): Tool[] {
    return [{ name, description: 'Discover and show local DevForge learning examples. Shows approved catalog content only; does not execute IDE actions.', inputSchema: z.toJSONSchema(schema) as Tool['inputSchema'] }];
  }
  getTool(toolName: string): ToolProvider | undefined {
    if (toolName !== name) return;
    return { inputSchema: schema, handler: async raw => {
      let value: unknown; try { value = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return { status: 'error', code: 'invalid_request' }; }
      const parsed = schema.safeParse(value); if (!parsed.success) return { status: 'error', code: 'invalid_request' };
      if (!await this.trust.getWorkspaceTrust()) return { status: 'error', code: 'permission_denied' };
      if (parsed.data.action === 'list') return { status: 'ok', interactions: interactionCatalog.map(({ id, type, surface }) => ({ id, type, surface })), note: 'Tooltips require their review dialog anchor to be open. Guided actions are not implemented.' };
      return { requestId: parsed.data.requestId, interactionId: parsed.data.interactionId, ...await this.show(parsed.data.interactionId) };
    } };
  }
  async show(id: InteractionId): Promise<Record<string, string>> {
    const entry = getInteraction(id);
    if (entry.type === 'guided_event') return { status: 'unsupported', reason: 'Guided IDE actions are not implemented.' };
    if (entry.surface === 'tooltip') {
      const control = entry.anchor && this.anchors.get(entry.anchor);
      if (!control || !control.element.isConnected) return { status: 'unsupported', reason: 'Open the corresponding review dialog first.' };
      control.button.focus(); control.show(); return { status: 'shown' };
    }
    if (this.busy) return { status: 'busy', reason: 'Another learning dialog is open.' };
    this.busy = true;
    try {
      const content = createLearningContent(entry); const css = document.createElement('style'); css.textContent = style; content.prepend(css);
      const result = await new ConfirmDialog({ title: entry.title, msg: content, ok: 'Got it', cancel: 'Close', maxWidth: 640 }).open();
      return { status: result === true ? 'completed' : 'dismissed' };
    } finally { this.busy = false; }
  }
}
