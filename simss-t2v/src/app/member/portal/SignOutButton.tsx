'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Signs the member out, then returns them to the login page. */
export default function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (signOutError) {
      console.error('Sign-out request failed:', signOutError);
    } finally {
      router.replace('/auth/login');
      router.refresh();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
    >
      {busy ? 'Signing out…' : 'Sign Out'}
    </button>
  );
}
