import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const pool = await getDbConnection();
    const result = await pool.request().query(`
      SELECT CategoryId, CategoryName, TokenMultiplierPerKg, IsEligible
      FROM dbo.WasteCategories
      WHERE IsEligible = 1
      ORDER BY CategoryName ASC
    `);

    return NextResponse.json({ success: true, categories: result.recordset });
  } catch (error) {
    console.error('Failed to fetch categories:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { items } = body as {
      items: Array<{ categoryId: string; categoryName: string; weightKg: number; tokens?: number; points?: number }>;
    };

    if (!items || items.length === 0) {
      return NextResponse.json({ success: false, message: 'No items provided in pre-listing.' }, { status: 400 });
    }

    const normalizedItems = items.map((i) => ({
      ...i,
      weightKg: Number(i.weightKg),
      tokens: Number(i.tokens ?? i.points ?? 0),
    }));

    const totalWeight = normalizedItems.reduce((sum, i) => sum + i.weightKg, 0);
    const totalYield = normalizedItems.reduce((sum, i) => sum + i.tokens, 0);

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const preListingCode = `TXN-PL-${dateStr}-${randomSuffix}`;
    const preListingId = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const pool = await getDbConnection();
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      await new sql.Request(transaction)
        .input('PreListingId', sql.UniqueIdentifier, preListingId)
        .input('PreListingCode', sql.VarChar(50), preListingCode)
        .input('MemberId', sql.UniqueIdentifier, session.userId)
        .input('EstimatedTotalWeightKg', sql.Decimal(10, 2), totalWeight)
        .input('EstimatedTokensYield', sql.Decimal(10, 2), totalYield)
        .input('Status', sql.VarChar(25), 'PENDING_INSPECTION')
        .input('ExpiresAt', sql.DateTime, expiresAt)
        .query(`
          INSERT INTO dbo.WastePreListings (PreListingId, PreListingCode, MemberId, EstimatedTotalWeightKg, EstimatedTokensYield, Status, DeclaredAt, ExpiresAt)
          VALUES (@PreListingId, @PreListingCode, @MemberId, @EstimatedTotalWeightKg, @EstimatedTokensYield, @Status, SYSDATETIME(), @ExpiresAt)
        `);

      for (const item of normalizedItems) {
        await new sql.Request(transaction)
          .input('PreListingItemId', sql.UniqueIdentifier, crypto.randomUUID())
          .input('PreListingId', sql.UniqueIdentifier, preListingId)
          .input('CategoryId', sql.UniqueIdentifier, item.categoryId)
          .input('EstimatedWeightKg', sql.Decimal(10, 2), item.weightKg)
          .input('EstimatedTokens', sql.Decimal(10, 2), item.tokens)
          .input('ComplianceSelfCheck', sql.Bit, 1)
          .query(`
            INSERT INTO dbo.WastePreListingItems (PreListingItemId, PreListingId, CategoryId, EstimatedWeightKg, EstimatedTokens, ComplianceSelfCheck)
            VALUES (@PreListingItemId, @PreListingId, @CategoryId, @EstimatedWeightKg, @EstimatedTokens, @ComplianceSelfCheck)
          `);
      }

      await transaction.commit();

      return NextResponse.json({
        success: true,
        preListing: {
          preListingCode,
          declaredAt: now.toLocaleString(),
          totalWeight,
          totalYield,
        },
      });
    } catch (txError) {
      await transaction.rollback();
      throw txError;
    }
  } catch (error) {
    console.error('Failed to create pre-listing:', error);
    return NextResponse.json({ success: false, message: 'Failed to submit pre-listing.' }, { status: 500 });
  }
}