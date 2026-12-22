import type { TextEdit } from './ide.js';

/** Internal, provider-independent UI signals. These are data, never executable UI. */
export interface ReviewFile { uri: string; version: number; before: string; edits: TextEdit[] }
export interface ReviewPreview { changeId: string; operation: string; files: ReviewFile[]; expires: number }
/** Compact, content-free status for an agent waiting on a human decision. */
export type ReviewOutcome = 'ready' | 'waiting' | 'applied' | 'rejected' | 'conflict' | 'expired' | 'error' | 'unknown';
export type ReviewSignal =
  | { type: 'preview.ready'; preview: ReviewPreview }
  | { type: 'apply.requested'; changeId: string }
  | { type: 'apply.completed'; changeId: string }
  | { type: 'preview.rejected'; changeId: string }
  | { type: 'preview.expired'; changeId: string }
  | { type: 'apply.failed'; changeId: string; code: string; message: string };
export type ReviewSignalSink = (signal: ReviewSignal) => void;
