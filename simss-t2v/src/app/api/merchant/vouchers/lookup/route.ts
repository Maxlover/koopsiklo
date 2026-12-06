import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const voucherCode = searchParams.get('voucherCode');

    if (!voucherCode) {
      return NextResponse.json({ success: false, message: 'Voucher code is required.' }, { status: 400 });
    }

    const pool = await getDbConnection();
    const result = await pool.request()
      .input('VoucherCode', sql.VarChar, voucherCode.trim().toUpperCase())
      .query(`
        SELECT 
          v.VoucherCode AS voucherCode,
          TRIM(u.FullName) AS memberName,
          TRIM(r.RewardName) AS rewardName,
          ISNULL(v.TokenValueEquivalent, 0) AS pointsDeducted,
          ISNULL(v.TokenValueEquivalent, 0) AS reimbursementPts,
          TRIM(v.Status) AS status,
          v.ExpiresAt AS expiresAt
        FROM dbo.Vouchers v
        INNER JOIN dbo.Users u ON u.UserId = v.MemberId
        LEFT JOIN dbo.RedemptionRequests rr ON rr.RedemptionId = v.RedemptionId
        LEFT JOIN dbo.RewardItems r ON r.RewardId = rr.RewardId
        WHERE UPPER(TRIM(v.VoucherCode)) = UPPER(TRIM(@VoucherCode))
      `);

    const voucher = result.recordset[0];

    if (!voucher) {
      return NextResponse.json({ success: false, message: 'Voucher code not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      voucher,
    });
  } catch (error: any) {
    console.error('Failed to lookup voucher:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}