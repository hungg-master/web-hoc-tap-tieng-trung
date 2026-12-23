import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const stretch = promisify(scrypt);
export async function hashPassword(value: string) {
  const salt = randomBytes(16).toString('hex');
  const key = (await stretch(value, salt, 64)) as Buffer;
  return salt + '.' + key.toString('hex');
}
export async function matchesPassword(value: string, hash: string) {
  const [salt, key] = hash.split('.');
  return timingSafeEqual(Buffer.from(key, 'hex'), (await stretch(value, salt, 64)) as Buffer);
}
export async function localLogin(password: string, account: { hash: string | null; locked: boolean }) {
  return !account.locked && !!account.hash && matchesPassword(password, account.hash);
}
export function matchesToken(saved: string | null, until: Date | null, submitted: string, now: number) {
  return !!saved && saved === submitted && !!until && until.getTime() > now;
}
export function canViewFile(role: string, work: boolean, exam: boolean) {
  return role === 'teacher' || work || exam;
}
export function identify(
  candidate: { username: string; email?: string | null },
  users: { username: string; email: string | null; id: string }[],
) {
  const a = users.find((t) => t.username === candidate.username);
  const b = candidate.email ? users.find((t) => t.email === candidate.email) : null;
  if ((a && b && a.id !== b.id) || (a?.email && candidate.email && candidate.email !== a.email))
    return { type: 'conflict' } as const;
  if (a || b) return { type: 'existing', id: (a || b)!.id } as const;
  return { type: 'new' } as const;
}
