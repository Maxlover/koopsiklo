import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pool = await getDbConnection();

    // 1. Fetch exact Admin Metrics corresponding to the reference dashboard
    const metricsRes = await pool.request().query(`
      SELECT 
        (SELECT COUNT(1) FROM dbo.Users WHERE UPPER(TRIM(KYCStatus)) = 'PENDING') AS pendingKycCount,
        (SELECT COUNT(1) FROM dbo.Users WHERE IsActive = 1) AS activeMembersCount,
        (SELECT ISNULL(SUM(TokenValueEquivalent), 0) FROM dbo.Vouchers) AS totalIssuedTokens,
        (SELECT COUNT(1) FROM dbo.Vouchers WHERE UPPER(TRIM(Status)) = 'REDEEMED') AS fulfilledVouchersCount
    `);

    // 2. Fetch Waste Categories for Pricing Configuration Cards
    const categoriesRes = await pool.request().query(`
      SELECT 
        CategoryId AS categoryId,
        TRIM(CategoryName) AS categoryName,
        TokenMultiplierPerKg AS tokenMultiplierPerKg,
        IsEligible AS isEligible,
        CreatedDate AS createdDate,
        LastUpdatedDate AS lastUpdatedDate
      FROM dbo.WasteCategories
      ORDER BY CreatedDate ASC
    `);

    return NextResponse.json({
      success: true,
      metrics: metricsRes.recordset[0] || {
        pendingKycCount: 0,
        activeMembersCount: 0,
        totalIssuedTokens: 0,
        fulfilledVouchersCount: 0,
      },
      categories: categoriesRes.recordset || [],
    });
  } catch (error: any) {
    console.error('Admin stats error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}