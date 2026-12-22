import { previewSignalSchema } from '../interaction/preview-nudge.js';
import type { z } from 'zod';

export type DiagnosticEvent = { runId: string; phase: string; outcome: string; at: number; elapsedMs: number; signal?: z.infer<typeof previewSignalSchema> };
/** Storage boundary for local developer evidence. It does not confer approval. */
export interface DiagnosticStore { append(event: DiagnosticEvent): void; recent(limit: number): DiagnosticEvent[]; close(): void }
