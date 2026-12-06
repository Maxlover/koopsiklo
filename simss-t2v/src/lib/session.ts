import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';

/**
 * Member session handling.
 *
 * The cookie carries the member's UserId and their SessionEpoch. Bumping
 * dbo.Users.SessionEpoch invalidates every session the member holds, which is
 * the column's purpose — no session table needed.
 *
 * The value is signed with SESSION_SECRET, so a tampered cookie fails
 * verification rather than being trusted.
 */

const COOKIE_NAME = 't2v_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 8; // 8 hours

export type SessionPayload = {
  userId: string;
  epoch: number;
};

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET is missing or shorter than 32 characters.');
  }
  return secret;
}

function sign(value: string): string {
  return createHmac('sha256', getSecret()).update(value).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  if (bufferA.length !== bufferB.length) return false;
  return timingSafeEqual(bufferA, bufferB);
}

/** `userId.epoch.signature` — the signature covers everything before it. */
export function createSessionToken(payload: SessionPayload): string {
  const body = `${payload.userId}.${payload.epoch}`;
  return `${body}.${sign(body)}`;
}

export function readSessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [userId, epochRaw, signature] = parts;
  if (!safeEqual(signature, sign(`${userId}.${epochRaw}`))) return null;

  const epoch = Number(epochRaw);
  if (!Number.isInteger(epoch)) return null;

  return { userId, epoch };
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NAME, createSessionToken(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return readSessionToken(store.get(COOKIE_NAME)?.value);
}

export { COOKIE_NAME, SESSION_MAX_AGE_SECONDS };
