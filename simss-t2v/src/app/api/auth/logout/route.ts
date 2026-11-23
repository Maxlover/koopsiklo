import { NextResponse } from 'next/server';
import { clearSessionCookie } from '@/lib/session';

/** Signs the member out by clearing the session cookie. */
export async function POST() {
  await clearSessionCookie();
  return NextResponse.json({ success: true });
}
