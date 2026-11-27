import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { HttpException } from '@nestjs/common';
export const sessionHash = (token: string) =>
  createHash('sha256').update(token).digest('hex');
export const csrfFor = (token: string) =>
  createHmac('sha256', token).update('community-csrf-v1').digest('hex');
export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
export async function passwordHash(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `scrypt-v1$${salt}$${(await derive(password, salt)).toString('hex')}`;
}
export async function passwordMatches(
  password: string,
  encoded?: string,
): Promise<boolean> {
  const parts = encoded?.split('$');
  const salt =
    parts?.[0] === 'scrypt-v1' && /^[a-f0-9]{32}$/.test(parts[1] ?? '')
      ? parts[1]!
      : '0'.repeat(32);
  const actual = await derive(password, salt);
  const expected = Buffer.from(parts?.[2] ?? '0'.repeat(128), 'hex');
  return (
    !!encoded &&
    expected.length === actual.length &&
    timingSafeEqual(expected, actual)
  );
}
export function requireOrigin(origin: string | undefined): void {
  const allowed = (
    process.env.WEB_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000'
  )
    .split(',')
    .map((value) => value.trim());
  if (!origin || !allowed.includes(origin))
    throw new HttpException('Origin not allowed', 403);
}
export function cookieToken(cookie: string | undefined): string | undefined {
  if (!cookie || cookie.length > 8192) return;
  const token = cookie
    .split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith('cc_account='))
    ?.slice(11);
  return token && /^[a-zA-Z0-9_-]{43}$/.test(token) ? token : undefined;
}
