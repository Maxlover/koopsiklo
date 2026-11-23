import { URLSearchParams } from 'url';

export interface OtpResponse {
  success: boolean;
  skipped?: boolean;
  provider?: 'itexmo' | 'none';
  data?: any;
  error?: string;
}

const GSM_7BIT_REGEX =
  /^[A-Za-z0-9@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;

function buildOtpMessage(header: string, otpCode: string): string {
  return `${header}: Your verification code is ${otpCode}. Valid for 5 minutes.`;
}

export async function sendTrash2ValueOtp(
  recipientNumber: string,
  otpCode: string
): Promise<OtpResponse> {
  const isOtpEnabled = process.env.OTP_ENABLE?.trim().toUpperCase() === 'YES';

  if (!isOtpEnabled) {
    console.log('[OTP] OTP_ENABLE is not set to YES. SMS sending is disabled.');
    return {
      success: true,
      skipped: true,
      provider: 'none',
      data: 'OTP disabled in configuration.',
    };
  }

  const itexmoResult = await sendViaItexmo(recipientNumber, otpCode);
  if (itexmoResult.success) {
    return { ...itexmoResult, provider: 'itexmo' };
  }

  return {
    success: false,
    provider: 'none',
    error: `iTexMo failed: ${itexmoResult.error}`,
  };
}

async function sendViaItexmo(
  recipientNumber: string,
  otpCode: string
): Promise<OtpResponse> {
  // Force HTTPS so fetch() never downgrades POST to GET on an HTTP->HTTPS redirect
  const rawUrl = (process.env.OTP_URL || 'https://api.itexmo.com/api/broadcast').trim();
  const url = rawUrl.replace(/^http:\/\//i, 'https://');

  const email = process.env.OTP_EMAIL?.trim();
  const password = process.env.OTP_PASSWORD;
  const apiCode = process.env.OTP_APICODE?.trim();
  const senderId = (process.env.OTP_SENDER_ID || process.env.OTP_HEADER || '').trim();
  const header = (process.env.OTP_HEADER || senderId || 'Koop-Siklo').trim();

  if (!email || !password || !apiCode) {
    return {
      success: false,
      error: 'Missing iTexMo credentials (OTP_EMAIL, OTP_PASSWORD, OTP_APICODE).',
    };
  }

  const cleanRecipient = recipientNumber.trim();
  if (!cleanRecipient) {
    return { success: false, error: 'Recipient number is required.' };
  }

  const message = buildOtpMessage(header, otpCode);

  if (message.length > 160) {
    return {
      success: false,
      error: `OTP message exceeds 160-character limit (${message.length} chars).`,
    };
  }

  if (!GSM_7BIT_REGEX.test(message)) {
    return {
      success: false,
      error: 'OTP message contains non-GSM-7BIT characters or emojis not supported by iTexMo.',
    };
  }

  try {
    const payload: Record<string, any> = {
      Email: email,
      Password: password,
      ApiCode: apiCode,
      Recipients: [cleanRecipient],
      Message: message,
    };

    if (senderId) {
      payload.Senderld = senderId;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const responseText = await response.text();
    let responseBody: any;
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = responseText;
    }

    const isObject = typeof responseBody === 'object' && responseBody !== null;
    const apiReportedError = isObject && responseBody.Error === true;
    const zeroAcceptedWithFailures =
      isObject &&
      typeof responseBody.Accepted === 'number' &&
      responseBody.Accepted === 0 &&
      typeof responseBody.Failed === 'number' &&
      responseBody.Failed > 0;

    if (!response.ok || apiReportedError || zeroAcceptedWithFailures) {
      const detail = isObject
        ? JSON.stringify(responseBody.Message ?? responseBody)
        : responseText || `HTTP ${response.status}`;
      return {
        success: false,
        error: `iTexMo error (HTTP ${response.status}): ${detail}`,
      };
    }

    return {
      success: true,
      data: responseBody,
    };
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || String(error),
    };
  }
}