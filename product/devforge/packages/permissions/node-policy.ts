import { realpath } from 'node:fs/promises';
import { relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';

export function allowedRequest(token: string | undefined, authorization: string | undefined, origin: string | undefined, host: string | undefined): boolean {
  if (!token || token.length < 32 || origin !== undefined || !host || !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return false;
  const expected = Buffer.from(`Bearer ${token}`);
  const received = Buffer.from(authorization ?? '');
  return received.length === expected.length && timingSafeEqual(expected, received);
}
export async function containsRealFile(root: string, uri: string): Promise<boolean> {
  try {
    const rootUrl = new URL(root), fileUrl = new URL(uri);
    if (rootUrl.protocol !== 'file:' || fileUrl.protocol !== 'file:' || rootUrl.host || fileUrl.host || rootUrl.search || fileUrl.search || rootUrl.hash || fileUrl.hash) return false;
    const [base, target] = await Promise.all([realpath(fileURLToPath(rootUrl)), realpath(fileURLToPath(fileUrl))]);
    const path = relative(base, target);
    return path !== '' && !isAbsolute(path) && path !== '..' && !path.startsWith(`..\\`) && !path.startsWith('../');
  } catch { return false; }
}
