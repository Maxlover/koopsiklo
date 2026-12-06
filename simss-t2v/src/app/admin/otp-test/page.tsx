'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Send, CheckCircle2, AlertCircle, Clock, Smartphone } from 'lucide-react';

const DEFAULT_TEST_PHONE = '09620721049';
const GSM_7BIT_REGEX =
  /^[A-Za-z0-9@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;

export default function OtpTestPage() {
  const [phoneNumber, setPhoneNumber] = useState<string>(DEFAULT_TEST_PHONE);
  const [purpose, setPurpose] = useState<string>('MFA Login Test');
  const [otpCode, setOtpCode] = useState<string>('');
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [recipientDisplay, setRecipientDisplay] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(0);

  const [sending, setSending] = useState<boolean>(false);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<'success' | 'error' | 'info'>('info');
  const [rawApiResponse, setRawApiResponse] = useState<string | null>(null);

  const sampleOtpMessage = useMemo(() => {
    const sampleCode = otpCode || '123456';
    return `Koop-Siklo: Your verification code is ${sampleCode}. Valid for 5 minutes.`;
  }, [otpCode]);

  const isWithinOtpLength = sampleOtpMessage.length <= 160;
  const isGsm7BitCompatible = GSM_7BIT_REGEX.test(sampleOtpMessage);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setStatusMessage(null);
    setRawApiResponse(null);

    try {
      const res = await fetch('/api/otp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          provider: 'itexmo',
          phoneNumber: phoneNumber.trim() || DEFAULT_TEST_PHONE,
          purpose,
        }),
      });

      const data = await res.json().catch(() => ({}));
      setRawApiResponse(JSON.stringify(data, null, 2));

      if (!res.ok || !data?.success) {
        setStatusType('error');
        setStatusMessage(data?.message || data?.error || 'Failed to send OTP via iTexMo.');
        return;
      }

      setChallengeToken(data.challengeToken || null);
      setRecipientDisplay(data.recipient || phoneNumber);
      setExpiresAt(data.expiresAt || null);
      setOtpCode('');
      setCooldownSec(30);
      setStatusType('success');
      setStatusMessage(data.message || 'OTP sent successfully via iTexMo.');
    } catch (err: unknown) {
      setStatusType('error');
      setStatusMessage(err instanceof Error ? err.message : 'Network error while sending OTP.');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeToken) {
      setStatusType('error');
      setStatusMessage('Please send an OTP first before verifying.');
      return;
    }

    setVerifying(true);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/otp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          challengeToken,
          code: otpCode,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setStatusType('error');
        setStatusMessage(data?.message || data?.error || 'OTP verification failed.');
        return;
      }

      setStatusType('success');
      setStatusMessage(data.message || 'OTP verified successfully.');
    } catch (err: unknown) {
      setStatusType('error');
      setStatusMessage(err instanceof Error ? err.message : 'Network error while verifying OTP.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8 text-slate-900">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 mb-2">
            <Smartphone className="w-3.5 h-3.5" />
            Koop-Siklo (K-S) — iTexMo V5 OTP Sandbox
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            SMS OTP Delivery &amp; Verification Test
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Test outbound SMS one-time passcodes via <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">otpService.ts</code> (iTexMo V5 <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">/api/broadcast-otp</code>, max 160 chars, GSM-7BIT) and verify 6-digit codes.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-500">
            <span>
              Length: <strong className={isWithinOtpLength ? 'text-emerald-700' : 'text-rose-700'}>{sampleOtpMessage.length}/160</strong>
            </span>
            <span>•</span>
            <span>
              Encoding: <strong className={isGsm7BitCompatible ? 'text-emerald-700' : 'text-rose-700'}>{isGsm7BitCompatible ? 'GSM-7BIT OK' : 'Non-GSM-7BIT'}</strong>
            </span>
          </div>
        </div>

        {/* Status Banner */}
        {statusMessage && (
          <div
            className={`p-4 rounded-xl border text-sm flex items-start gap-3 ${
              statusType === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusType === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-slate-100 border-slate-200 text-slate-800'
            }`}
          >
            {statusType === 'success' ? (
              <CheckCircle2 className="w-4 h-4 mt-0.5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 mt-0.5 text-rose-600 shrink-0" />
            )}
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Step 1: Send OTP */}
        <form
          onSubmit={handleSendOtp}
          className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">1. Send Test OTP</h2>
            {cooldownSec > 0 && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                <Clock className="w-3.5 h-3.5" />
                Resend in {cooldownSec}s
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                PH Mobile Number
              </label>
              <input
                type="tel"
                required
                placeholder="09620721049 or 639620721049"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Test Purpose Label
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={sending || cooldownSec > 0 || !isWithinOtpLength || !isGsm7BitCompatible}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-teal-600 text-white hover:bg-teal-700 transition disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {sending
              ? 'Sending SMS...'
              : cooldownSec > 0
              ? `Wait ${cooldownSec}s to Resend`
              : 'Send OTP via iTexMo'}
          </button>
        </form>

        {/* Step 2: Verify OTP */}
        <form
          onSubmit={handleVerifyOtp}
          className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">2. Verify Received 6-Digit Code</h2>
            {recipientDisplay && (
              <span className="text-xs text-slate-500">
                Target: <strong className="text-slate-800">{recipientDisplay}</strong>
                {expiresAt ? ` • Expires ${new Date(expiresAt).toLocaleTimeString()}` : ''}
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              placeholder="Enter 6-digit OTP"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base font-mono tracking-widest text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="submit"
              disabled={verifying || !challengeToken || otpCode.length < 6}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 transition disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              {verifying ? 'Verifying...' : 'Verify OTP'}
            </button>
          </div>
        </form>

        {/* Provider Debug Output */}
        {rawApiResponse && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              iTexMo API Response Payload
            </h3>
            <pre className="text-xs bg-slate-950 text-emerald-300 p-4 rounded-xl overflow-x-auto">
              {rawApiResponse}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}