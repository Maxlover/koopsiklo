import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { sendTrash2ValueOtp } from '@/lib/otpService';

// export const dynamic = 'force-dynamic';

let ephemeralFallbackSecret: string | null = null;

function normalizePhPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length === 12) {
    return digits; // e.g., 639620721049
  }
  if (digits.startsWith('09') && digits.length === 11) {
    return `63${digits.slice(1)}`; // convert 09XXXXXXXXX -> 639XXXXXXXXX
  }
  if (digits.startsWith('9') && digits.length === 10) {
    return `63${digits}`;
  }
  return null;
}

function getSigningSecret(): string {
  const secret = (process.env.OTP_SIGNING_SECRET || process.env.OTP_PASSWORD || '').trim();
  if (secret) {
    return secret;
  }
  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralFallbackSecret;
}

function signOtpPayload(payloadBase64: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadBase64)
    .digest('hex');
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = body?.action === 'verify' ? 'verify' : 'send';

    if (action === 'send') {
      const rawPhone = String(body?.phoneNumber || '09620721049');
      const normalizedPhone = normalizePhPhone(rawPhone);
      if (!normalizedPhone) {
        return NextResponse.json(
          {
            success: false,
            message: 'Enter a valid PH mobile number (e.g., 09620721049 or 639620721049).',
          },
          { status: 400 }
        );
      }

      const purpose = String(body?.purpose || 'K-S Verification').trim().slice(0, 50);
      const otpCode = String(crypto.randomInt(100000, 999999));
      const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

      const smsResult = await sendTrash2ValueOtp(normalizedPhone, otpCode);
      if (!smsResult.success) {
        return NextResponse.json(
          {
            success: false,
            message: smsResult.error || 'Failed to send OTP via iTexMo.',
            error: smsResult.error,
            providerResponse: smsResult,
          },
          { status: 502 }
        );
      }

      const payload = {
        phone: normalizedPhone,
        otp: otpCode,
        exp: expiresAt,
      };
      const payloadBase64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
      const signature = signOtpPayload(payloadBase64);
      const challengeToken = `${payloadBase64}.${signature}`;

      const statusMessage = smsResult.skipped
        ? `OTP-free test mode active: SMS bypassed for +${normalizedPhone} (${purpose}).`
        : `OTP sent via iTexMo to +${normalizedPhone}.`;

      return NextResponse.json({
        success: true,
        message: statusMessage,
        recipient: `+${normalizedPhone}`,
        expiresAt,
        challengeToken,
        provider: smsResult.provider || 'itexmo',
        skipped: Boolean(smsResult.skipped),
        providerResponse: smsResult,
      });
    }

    // Verify OTP action
    const challengeToken = String(body?.challengeToken || '');
    const submittedCode = String(body?.code || '').trim();

    if (!challengeToken || !submittedCode) {
      return NextResponse.json(
        { success: false, message: 'OTP challenge token and 6-digit code are required.' },
        { status: 400 }
      );
    }

    const parts = challengeToken.split('.');
    if (parts.length !== 2) {
      return NextResponse.json(
        { success: false, message: 'Invalid OTP challenge token.' },
        { status: 400 }
      );
    }

    const [payloadBase64, providedSig] = parts;
    const expectedSig = signOtpPayload(payloadBase64);

    const sigBufA = Buffer.from(providedSig, 'utf8');
    const sigBufB = Buffer.from(expectedSig, 'utf8');
    if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
      return NextResponse.json(
        { success: false, message: 'OTP signature verification failed.' },
        { status: 401 }
      );
    }

    const decoded = JSON.parse(Buffer.from(payloadBase64, 'base64url').toString('utf8')) as {
      phone: string;
      otp: string;
      exp: number;
    };

    if (Date.now() > decoded.exp) {
      return NextResponse.json(
        { success: false, message: 'OTP has expired. Please request a new code.' },
        { status: 400 }
      );
    }

    if (submittedCode !== decoded.otp) {
      return NextResponse.json(
        { success: false, message: 'Incorrect OTP code. Please try again.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `OTP verified successfully for +${decoded.phone}.`,
      verifiedPhone: `+${decoded.phone}`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'OTP request failed.';
    console.error('OTP Test Route Error:', error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}