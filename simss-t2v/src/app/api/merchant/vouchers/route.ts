import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pool = await getDbConnection();

    // 1. Fetch Summary Metrics
    const statsRes = await pool.request().query(`
      SELECT 
        (SELECT COUNT(*) FROM dbo.Vouchers WHERE Status = 'REDEEMED') AS totalScans,
        (SELECT COUNT(*) FROM dbo.Vouchers WHERE Status = 'ISSUED') AS pendingSettlements,
        (SELECT ISNULL(SUM(TokenValueEquivalent), 0) FROM dbo.Vouchers WHERE Status = 'REDEEMED') AS totalReimbursementPts
    `);

    const summary = statsRes.recordset[0] || { totalScans: 0, pendingSettlements: 0, totalReimbursementPts: 0 };

    // 2. Fetch Recent Settlement / Redemption Logs
    const logsRes = await pool.request().query(`
      SELECT TOP 20
        v.VoucherId AS settlementId,
        v.VoucherCode AS voucherCode,
        ISNULL(u.FullName, 'Walk-in Member') AS memberName,
        ISNULL(r.RewardName, 'Coop Benefit Voucher') AS rewardName,
        ISNULL(r.TokenCost, v.TokenValueEquivalent) AS pointsDeducted,
        v.TokenValueEquivalent AS reimbursementPts,
        v.Status AS status,
        v.RedeemedAt AS settledAt
      FROM dbo.Vouchers v
      LEFT JOIN dbo.Users u ON v.MemberId = u.UserId
      LEFT JOIN dbo.RedemptionRequests rr ON v.RedemptionId = rr.RedemptionId
      LEFT JOIN dbo.RewardItems r ON rr.RewardId = r.RewardId
      WHERE v.Status = 'REDEEMED'
      ORDER BY v.RedeemedAt DESC
    `);

    return NextResponse.json({
      success: true,
      totalScans: summary.totalScans,
      pendingSettlements: summary.pendingSettlements,
      totalReimbursementPts: summary.totalReimbursementPts,
      settlements: logsRes.recordset,
    });
  } catch (error: any) {
    console.error('Failed to load merchant settlement logs:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}