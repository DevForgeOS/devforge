/** Document-review orchestration is independent of IDE, transport and rendering. */
export interface ReviewSnapshot { version: number; text: string }
export interface DocumentReviewHost {
  snapshot(): ReviewSnapshot;
  review(snapshot: ReviewSnapshot): Promise<string | undefined>;
  allowed(): Promise<boolean>;
  apply(version: number, text: string): void;
  save(): Promise<void>;
}
export async function reviewDocument(host: DocumentReviewHost): Promise<Record<string, unknown>> {
  if (!await host.allowed()) return { status: 'error', code: 'permission_denied' };
  const before = host.snapshot();
  if (before.text.length > 200_000) return { status: 'error', code: 'limit_exceeded' };
  const revised = await host.review(before);
  if (revised === undefined) return { status: 'cancelled', changed: false };
  if (revised.length > 200_000) return { status: 'error', code: 'limit_exceeded' };
  if (!await host.allowed()) return { status: 'error', code: 'permission_denied' };
  const current = host.snapshot();
  if (current.version !== before.version || current.text !== before.text) return { status: 'error', code: 'conflict', message: 'The document changed while it was being reviewed. Reopen the review.' };
  const changed = revised !== before.text;
  if (changed) host.apply(before.version, revised);
  try { await host.save(); }
  catch { return { status: 'error', code: 'save_failed', changed, message: 'The editor may contain your changes, but saving failed. Check the document in the IDE.' }; }
  const after = host.snapshot();
  return { status: 'saved', changed, version: after.version, message: changed ? 'The developer edited and saved this document. Read it if its contents are needed.' : 'The developer reviewed and saved this document without changes.' };
}

export function headings(text: string): { title: string; offset: number }[] {
  return [...text.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)].slice(0, 200).map(match => ({ title: match[1].slice(0, 120), offset: match.index! }));
}
