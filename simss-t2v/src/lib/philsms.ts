export interface SendSmsParams {
  recipient: string; // e.g., "639620721049"
  message: string;
  senderId?: string;
  type?: 'plain' | 'unicode';
}

export async function sendPhilSms({
  recipient,
  message,
  senderId,
  type = 'plain',
}: SendSmsParams) {
  const token = process.env.PHILSMS_API_TOKEN?.trim();
  if (!token) {
    throw new Error('Missing PHILSMS_API_TOKEN environment variable.');
  }

  const endpoint =
    process.env.PHILSMS_API_URL?.trim() ||
    'https://dashboard.philsms.com/api/v3/sms/send';

  const resolvedSender = (
    senderId ??
    process.env.PHILSMS_SENDER_ID ??
    'PhilSMS'
  ).trim();

  const payload = {
    recipient: recipient.trim(),
    sender_id: resolvedSender,
    type,
    message,
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok || data?.status === 'error') {
    throw new Error(
      data?.message || `PhilSMS request failed with status ${res.status}`
    );
  }

  return data;
}