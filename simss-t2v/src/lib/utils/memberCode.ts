/**
 * Member code and QR identifier generation.
 *
 * Format: <BarangayCode>-<NNNNNN>
 *   e.g. barangay code 0421200016 -> 0421200016-000001
 */

import sql from 'mssql';

export const ROLE_NAMES = {
  coopAdmin: 'CoopAdmin',
  coopMember: 'CoopMember',
  mrfInspector: 'MRFInspector',
  voucherSettlementOfficer: 'VoucherSettlementOfficer',
  wasteBuyer: 'WasteBuyer',
  merchantInventoryManager: 'MerchantInventoryManager'
} as const;

export const MEMBER_ROLE_NAME = ROLE_NAMES.coopMember;

/** Sequence width. Six digits holds 999,999 members per barangay. */
export const SEQUENCE_DIGITS = 6;

type Queryable = sql.ConnectionPool | sql.Transaction;

/**
 * Keeps digits only and pads to a fixed width.
 *
 * Returns null when the value carries no digits at all, so a caller that passes
 * a name instead of a PSGC code fails loudly rather than writing an all-zero
 * prefix that looks plausible.
 */
export function normaliseBarangayCode(value: string, width = 10): string | null {
  const digits = value.replace(/\D/g, '');
  if (!digits) return null;
  return digits.padStart(width, '0').slice(-width);
}

export async function generateStructuredMemberCode(
  queryable: Queryable,
  barangayCode: string,
): Promise<string> {
  const normalised = normaliseBarangayCode(barangayCode);
  if (!normalised) {
    throw new Error(
      `Cannot build a member code: barangay code "${barangayCode}" contains no digits. ` +
        'The form must post the PSGC code, not the barangay name.',
    );
  }

  const prefix = `${normalised}-`;

  const result = await queryable
    .request()
    .input('PrefixPattern', sql.VarChar(60), `${prefix}%`)
    .query<{ NextSequence: number }>(`
      SELECT ISNULL(MAX(TRY_CAST(RIGHT(MemberCode, ${SEQUENCE_DIGITS}) AS INT)), 0) + 1 AS NextSequence
      FROM dbo.Users
      WHERE MemberCode LIKE @PrefixPattern
    `);

  const next = result.recordset[0]?.NextSequence ?? 1;
  if (!Number.isInteger(next) || next < 1) {
    throw new Error(`Member code sequence for barangay ${normalised} is not a valid number.`);
  }
  if (next >= 10 ** SEQUENCE_DIGITS) {
    throw new Error(`Barangay ${normalised} has reached the ${SEQUENCE_DIGITS}-digit member code limit.`);
  }

  return `${prefix}${String(next).padStart(SEQUENCE_DIGITS, '0')}`;
}

export function generateQRCodeIdentifier(memberCode: string): string {
  return `T2V:${memberCode}:${memberCode.length.toString(36).toUpperCase()}`;
}
