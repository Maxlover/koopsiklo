import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

// CREATE Waste Category
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { categoryName, tokenMultiplierPerKg } = body;

    if (!categoryName || !tokenMultiplierPerKg || isNaN(tokenMultiplierPerKg)) {
      return NextResponse.json({ success: false, message: 'Valid category name and multiplier required.' }, { status: 400 });
    }

    const pool = await getDbConnection();
    await pool.request()
      .input('CategoryName', categoryName.trim())
      .input('TokenMultiplierPerKg', tokenMultiplierPerKg)
      .query(`
        INSERT INTO dbo.WasteCategories (CategoryId, CategoryName, TokenMultiplierPerKg, IsEligible, CreatedDate, LastUpdatedDate)
        VALUES (NEWID(), @CategoryName, @TokenMultiplierPerKg, 1, SYSDATETIME(), SYSDATETIME())
      `);

    return NextResponse.json({ success: true, message: 'Waste category created successfully!' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

// UPDATE Waste Category (Edit Rate & Name)
export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { categoryId, categoryName, tokenMultiplierPerKg } = body;

    if (!categoryId || !categoryName || !tokenMultiplierPerKg || isNaN(tokenMultiplierPerKg)) {
      return NextResponse.json({ success: false, message: 'Category ID, name, and valid multiplier required.' }, { status: 400 });
    }

    const pool = await getDbConnection();
    await pool.request()
      .input('CategoryId', sql.UniqueIdentifier, categoryId)
      .input('CategoryName', categoryName.trim())
      .input('TokenMultiplierPerKg', tokenMultiplierPerKg)
      .query(`
        UPDATE dbo.WasteCategories 
        SET CategoryName = @CategoryName, 
            TokenMultiplierPerKg = @TokenMultiplierPerKg, 
            LastUpdatedDate = SYSDATETIME()
        WHERE CategoryId = CAST(@CategoryId AS uniqueidentifier)
      `);

    return NextResponse.json({ success: true, message: 'Waste category updated successfully!' });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}