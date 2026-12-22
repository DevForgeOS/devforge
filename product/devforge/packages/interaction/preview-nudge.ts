import { z } from 'zod';

/** Host-reported facts; no commands, markup, source text, or model-authored scripts. */
export const previewSignalSchema = z.object({
  type: z.literal('workspace.replace.preview'), version: z.literal(1),
  incomplete: z.boolean(), skipped: z.number().int().nonnegative().max(1_000_000)
}).strict();

/** Known native interaction resolved from structured facts. It cannot authorize an edit. */
export function previewNudge(input: unknown) {
  const parsed = previewSignalSchema.safeParse(input);
  if (!parsed.success) return { status: 'invalid' as const };
  if (!parsed.data.incomplete && parsed.data.skipped === 0) return { status: 'not_needed' as const };
  return { status: 'requested' as const, interaction: {
    id: 'workspace.replace.incomplete', version: 1,
    message: 'Some files could not be included. Review the preview and narrow the scope before replacing.',
    actions: ['Review preview', 'Do not show again'] as const
  } };
}

/** Evaluate one sanitized recorded signal without calling a host or applying changes. */
export function replayPreviewNudge(input: unknown, suppressed: boolean) {
  const result = previewNudge(input);
  if (result.status !== 'requested') return result.status;
  return suppressed ? 'suppressed' as const : 'would_request' as const;
}
