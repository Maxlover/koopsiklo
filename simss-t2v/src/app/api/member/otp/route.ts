import { NextResponse } from 'next/server';

const globalForOtp = global as unknown as {
  otpStore: Map<string, { code: string; expires: number }>;
};

const otpStore = globalForOtp.otpStore || new Map<string, { code: string; expires: number }>();
if (process.env.NODE_ENV !== 'production') globalForOtp.otpStore = otpStore;

// Formats local PH numbers (e.g., 09171234567 -> +639171234567 or direct string for iTexMo)
function formatRecipient(phone: string): string {
  return phone.trim().replace(/\s+/g, '');
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, phoneNumber, otpCode } = body;

    if (action === 'request') {
      if (!phoneNumber) {
        return NextResponse.json({ success: false, message: 'Phone number is required.' }, { status: 400 });
      }

      const formattedPhone = formatRecipient(phoneNumber);
      const generatedOtp = Math.floor(100000 + Math.random() * 900000).toString();
      const expires = Date.now() + 5 * 60 * 1000; // 5 minutes expiration

      otpStore.set(formattedPhone, { code: generatedOtp, expires });

      const header = process.env.OTP_HEADER || 'Koop-Siklo';
      const message = `${header}: Your verification code is ${generatedOtp}. Valid for 5 minutes.`;
      const isEnabled = process.env.OTP_ENABLE?.trim().toUpperCase() === 'YES';

      // --- OTP-FREE / DISABLED MODE ---
      if (!isEnabled) {
        return NextResponse.json({
          success: true,
          message: 'OTP_ENABLE is not YES. OTP-free mode active.',
          debugCode: generatedOtp,
          gatewayResponse: { simulated: true, recipient: formattedPhone, message },
        });
      }

      // iTexMo API configuration credentials
      const url = process.env.OTP_URL || 'http://api.itexmo.com/api/broadcast';
      const email = process.env.OTP_EMAIL;
      const password = process.env.OTP_PASSWORD;
      const apiCode = process.env.OTP_APICODE;
      const senderId = process.env.OTP_SENDER_ID;

      if (!email || !password || !apiCode) {
        return NextResponse.json({ success: false, message: 'Missing iTexMo credentials in environment variables.' }, { status: 500 });
      }

      // Replicating WebClient / cURL payload matching your snippet structure
      const params = new URLSearchParams();
      params.append('Email', email);
      params.append('Password', password);
      params.append('ApiCode', apiCode);
      params.append('Message', message);
      params.append('Recipients', JSON.stringify([formattedPhone]));
      
      if (senderId) {
        params.append('SenderId', senderId);
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });

      const responseText = await res.text();
      let gatewayData;
      try {
        gatewayData = JSON.parse(responseText);
      } catch {
        gatewayData = responseText;
      }

      if (!res.ok) {
        return NextResponse.json(
          {
            success: false,
            message: 'iTexMo gateway rejected the request.',
            gatewayResponse: gatewayData,
          },
          { status: res.status }
        );
      }

      return NextResponse.json({
        success: true,
        message: `OTP sent via iTexMo to ${formattedPhone}`,
        gatewayResponse: gatewayData,
      });
    }

    if (action === 'verify') {
      if (!phoneNumber || !otpCode) {
        return NextResponse.json({ success: false, message: 'Phone number and OTP code are required.' }, { status: 400 });
      }

      const formattedPhone = formatRecipient(phoneNumber);
      const record = otpStore.get(formattedPhone);

      if (!record) {
        return NextResponse.json(
          { success: false, message: `No active OTP request found for ${formattedPhone}.` },
          { status: 400 }
        );
      }

      if (Date.now() > record.expires) {
        otpStore.delete(formattedPhone);
        return NextResponse.json({ success: false, message: 'OTP has expired. Request a new code.' }, { status: 400 });
      }

      if (record.code !== otpCode.trim()) {
        return NextResponse.json({ success: false, message: 'Invalid verification code.' }, { status: 400 });
      }

      otpStore.delete(formattedPhone);
      return NextResponse.json({ success: true, message: 'OTP verified successfully!' });
    }

    return NextResponse.json({ success: false, message: 'Invalid action.' }, { status: 400 });
  } catch (error: any) {
    console.error('OTP Route Error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal server error.' }, { status: 500 });
  }
}