import type { ReviewFile } from '../contracts/review.js';

export function displayPath(uri: string): string {
  try { return decodeURIComponent(new URL(uri).pathname).replace(/^\/([a-zA-Z]:)/, '$1'); }
  catch { return uri; }
}
/** Show the complete changed span with bounded surrounding context, not entire files. */
export function editExcerpt(file: ReviewFile, index: number) {
  const edit = file.edits[index];
  const start = Math.max(0, edit.start - 180), end = Math.min(file.before.length, edit.end + 180);
  return { line: file.before.slice(0, edit.start).split('\n').length,
    prefix: (start ? '…' : '') + file.before.slice(start, edit.start),
    removed: file.before.slice(edit.start, edit.end), added: edit.text,
    suffix: file.before.slice(edit.end, end) + (end < file.before.length ? '…' : '') };
}
