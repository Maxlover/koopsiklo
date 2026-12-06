'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password.trim()) {
      setError('Please provide your phone/email/member code and PIN/password.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });

      const json = await res.json();

      if (!json.success) {
        setError(json.message || 'Login failed.');
        setLoading(false);
        return;
      }

      // Redirect based on role
      router.push(json.redirectUrl);
    } catch (err) {
      console.error('Login error:', err);
      setError('A network error occurred. Please try again.');
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#0d1527] text-slate-100 flex items-center justify-center p-6 font-sans">
      <div className="w-full max-w-md rounded-3xl bg-[#131e36] border border-slate-800 p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-black text-[#00e699]">Koop-Siklo</h1>
          <p className="text-xs text-slate-400">Cooperative Settlement Platform - Secure Sign In</p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl border border-rose-600/50 bg-rose-950/80 text-rose-300 text-xs font-bold">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Phone Number, Email, or Member Code
            </label>
            <input
              type="text"
              placeholder="e.g. 09171234567 or 0042120005-000112"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white focus:outline-none focus:border-[#00e699]"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Password or 4-Digit PIN
            </label>
            <input
              type="password"
              placeholder="••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white font-mono focus:outline-none focus:border-[#00e699]"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#00e699] hover:bg-[#00c885] py-3.5 text-xs font-black text-[#0d1527] shadow transition tracking-wider uppercase mt-4"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <div className="text-center pt-2 border-t border-slate-800">
          <p className="text-xs text-slate-400">
            Don't have an account?{' '}
            <a href="/member/register" className="text-[#00e699] font-bold hover:underline">
              Member Signup
            </a>
          </p>
        </div>
      </div>
    </main>
  );
}