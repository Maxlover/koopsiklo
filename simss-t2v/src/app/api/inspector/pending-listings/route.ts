import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pool = await getDbConnection();

    // 1. Fetch pending pre-listings
    const preListingsRes = await pool.request().query(`
      SELECT 
        p.PreListingId AS preListingId,
        TRIM(p.PreListingCode) AS preListingCode,
        TRIM(u.FullName) AS memberName,
        TRIM(u.MemberCode) AS memberCode,
        p.EstimatedTotalWeightKg AS estimatedTotalWeightKg,
        p.EstimatedTokensYield AS estimatedTokensYield,
        p.Status AS status,
        p.DeclaredAt AS declaredAt
      FROM dbo.WastePreListings p
      JOIN dbo.Users u ON p.MemberId = u.UserId
      WHERE UPPER(TRIM(p.Status)) = 'PENDING_INSPECTION'
      ORDER BY p.DeclaredAt DESC
    `);

    const listings = preListingsRes.recordset || [];

    // 2. Fetch itemized details for each pre-listing with multiplier
    const detailedListings = [];
    for (const item of listings) {
      const itemsRes = await pool.request()
        .input('PreListingId', item.preListingId)
        .query(`
          SELECT 
            i.PreListingItemId AS preListingItemId,
            i.CategoryId AS categoryId,
            TRIM(c.CategoryName) AS categoryName,
            c.TokenMultiplierPerKg AS tokenMultiplierPerKg,
            i.EstimatedWeightKg AS estimatedWeightKg,
            i.EstimatedTokens AS estimatedTokens
          FROM dbo.WastePreListingItems i
          JOIN dbo.WasteCategories c ON i.CategoryId = c.CategoryId
          WHERE i.PreListingId = CAST(@PreListingId AS uniqueidentifier)
        `);

      detailedListings.push({
        ...item,
        items: itemsRes.recordset || []
      });
    }

    return NextResponse.json({
      success: true,
      preListings: detailedListings,
    });
  } catch (error: any) {
    console.error('Inspector pre-listings API error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}