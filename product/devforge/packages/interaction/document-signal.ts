import { z } from 'zod';

/** Provider-neutral request to present a bounded proposal, never an execution grant. */
export const documentSignalSchema = z.object({
  schemaVersion: z.literal(1),
  requestId: z.string().uuid(),
  kind: z.enum(['plan', 'adr']),
  title: z.string().min(1).max(200),
  content: z.string().min(1).max(20000),
  workspace: z.string().min(1).max(255).optional()
}).strict();
export type DocumentSignal = z.infer<typeof documentSignalSchema>;
