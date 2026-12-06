import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const pool = await getDbConnection();
    const result = await pool.request().query(`
      SELECT 
        CategoryId AS categoryId, 
        CategoryName AS categoryName, 
        TokenMultiplierPerKg AS pointMultiplierPerKg 
      FROM dbo.WasteCategories 
      WHERE IsEligible = 1
      ORDER BY CategoryName ASC
    `);

    return NextResponse.json({
      success: true,
      categories: result.recordset,
    });
  } catch (error) {
    console.error('Failed to fetch categories:', error);
    return NextResponse.json({ success: false, categories: [], message: 'Internal Server Error' }, { status: 500 });
  }
}