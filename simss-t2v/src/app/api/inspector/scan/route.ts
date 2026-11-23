import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session'; // or your existing inspector session helper

// GET: Lookup pre-listing by Reference Code or Member QR Identifier + fetch available categories
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const memberId = searchParams.get('memberId');

    const pool = await getDbConnection();

    // Fetch all active waste categories so frontend can display Select Categories for extra items
    const categoriesResult = await pool.request().query(`
      SELECT CategoryId, CategoryName, TokenMultiplierPerKg 
      FROM dbo.WasteCategories 
      WHERE IsEligible = 1
      ORDER BY CategoryName ASC
    `);

    if (!code && !memberId) {
      return NextResponse.json({ 
        success: true, 
        categories: categoriesResult.recordset 
      });
    }

    let queryStr = `
      SELECT 
        p.PreListingId,
        p.PreListingCode,
        p.Status,
        p.EstimatedTotalWeightKg,
        p.EstimatedTokensYield,
        m.UserId AS MemberId,
        m.FullName,
        m.MemberCode,
        m.Picture,
        m.KYCStatus
      FROM dbo.WastePreListings p
      INNER JOIN dbo.Users m ON m.UserId = p.MemberId
      WHERE 
    `;

    const requestSql = pool.request();
    if (code) {
      queryStr += `p.PreListingCode = @Code AND p.Status = 'PENDING_INSPECTION'`;
      requestSql.input('Code', sql.VarChar, code);
    } else {
      queryStr += `m.QRCodeIdentifier = @MemberId AND p.Status = 'PENDING_INSPECTION'`;
      requestSql.input('MemberId', sql.VarChar, memberId);
    }

    const result = await requestSql.query(queryStr);
    const preListing = result.recordset[0];

    if (!preListing) {
      return NextResponse.json({ success: false, message: 'No pending pre-listing found for this code.' }, { status: 404 });
    }

    // Fetch items associated with the pre-listing including Category selection details
    const itemsResult = await pool
      .request()
      .input('PreListingId', sql.UniqueIdentifier, preListing.PreListingId)
      .query(`
        SELECT 
          i.PreListingItemId AS ItemId,
          c.CategoryId,
          c.CategoryName,
          c.TokenMultiplierPerKg,
          i.EstimatedWeightKg,
          i.EstimatedTokens
        FROM dbo.WastePreListingItems i
        INNER JOIN dbo.WasteCategories c ON c.CategoryId = i.CategoryId
        WHERE i.PreListingId = CAST(@PreListingId AS uniqueidentifier)
      `);

    return NextResponse.json({
      success: true,
      categories: categoriesResult.recordset,
      preListing: {
        ...preListing,
        items: itemsResult.recordset,
      },
    });
  } catch (error) {
    console.error('Failed to lookup pre-listing:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

// POST: Record MRF physical inspection, set admin approval to PENDING, update inventory batches, and log submission
export async function POST(request: Request) {
  try {
    // Dynamically retrieve the authenticated inspector session
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized inspector session.' }, { status: 401 });
    }
    const inspectorId = session.userId;

    const body = await request.json();
    const { preListingId, memberId, items } = body as {
      preListingId: string;
      memberId: string;
      items: Array<{ 
        itemId?: string; 
        isExtraItem?: boolean;
        actualWeightKg: number; 
        categoryId: string; 
        tokenMultiplier: number; 
      }>;
    };

    if (!preListingId || !memberId || !items || items.length === 0) {
      return NextResponse.json({ success: false, message: 'Invalid inspection payload.' }, { status: 400 });
    }

    const pool = await getDbConnection();
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      let totalActualWeight = 0;
      let totalEstimatedTokens = 0;

      for (const item of items) {
        const weight = Number(item.actualWeightKg || 0);
        const multiplier = Number(item.tokenMultiplier || 1);
        const tokensEarned = weight * multiplier;
        totalActualWeight += weight;
        totalEstimatedTokens += tokensEarned;

        // 1. If it's an extra item added during inspection, insert into WastePreListingItems
        if (item.isExtraItem || !item.itemId) {
          await new sql.Request(transaction)
            .input('NewItemId', sql.UniqueIdentifier, crypto.randomUUID())
            .input('PreListingId', sql.UniqueIdentifier, preListingId)
            .input('CategoryId', sql.UniqueIdentifier, item.categoryId)
            .input('EstimatedWeightKg', sql.Decimal(10, 2), weight)
            .input('EstimatedTokens', sql.Decimal(10, 2), tokensEarned)
            .query(`
              INSERT INTO dbo.WastePreListingItems (PreListingItemId, PreListingId, CategoryId, EstimatedWeightKg, EstimatedTokens, ComplianceSelfCheck)
              VALUES (@NewItemId, @PreListingId, @CategoryId, @EstimatedWeightKg, @EstimatedTokens, 1)
            `);
        } else {
          // Update existing pre-listed item with verified scale weight
          await new sql.Request(transaction)
            .input('ItemId', sql.UniqueIdentifier, item.itemId)
            .input('ActualWeight', sql.Decimal(10, 2), weight)
            .input('Tokens', sql.Decimal(10, 2), tokensEarned)
            .query(`
              UPDATE dbo.WastePreListingItems
              SET EstimatedWeightKg = @ActualWeight, EstimatedTokens = @Tokens
              WHERE PreListingItemId = @ItemId
            `);
        }

        // 2. Insert into WasteSubmissions with AdminApprovalStatus = 'PENDING' (Gate A completed)
        const subReq = new sql.Request(transaction);
        subReq.input('SubmissionId', sql.UniqueIdentifier, crypto.randomUUID());
        subReq.input('PreListingId', sql.UniqueIdentifier, preListingId);
        subReq.input('MemberId', sql.UniqueIdentifier, memberId);
        subReq.input('InspectorId', sql.UniqueIdentifier, inspectorId);
        subReq.input('CategoryId', sql.UniqueIdentifier, item.categoryId);
        subReq.input('ActualWeightKg', sql.Decimal(10, 2), weight);
        subReq.input('TokensEarned', sql.Decimal(10, 2), tokensEarned);
        subReq.input('Status', sql.VarChar(20), 'APPROVED');
        subReq.input('AdminApprovalStatus', sql.VarChar(20), 'PENDING');

        await subReq.query(`
          INSERT INTO dbo.WasteSubmissions (
            SubmissionId, PreListingId, MemberId, InspectorId, CategoryId, 
            ActualWeightKg, TokensEarned, Status, AdminApprovalStatus, SubmittedAt
          ) VALUES (
            @SubmissionId, @PreListingId, @MemberId, @InspectorId, @CategoryId, 
            @ActualWeightKg, @TokensEarned, @Status, @AdminApprovalStatus, SYSDATETIME()
          )
        `);

        // 3. Automatically accumulate physical stock into MRFInventoryBatches
        const batchReq = new sql.Request(transaction);
        batchReq.input('CategoryId', sql.UniqueIdentifier, item.categoryId);
        batchReq.input('WeightKg', sql.Decimal(10, 2), weight);

        await batchReq.query(`
          IF EXISTS (SELECT 1 FROM dbo.MRFInventoryBatches WHERE CategoryId = @CategoryId AND BatchStatus = 'ACCUMULATING')
            UPDATE dbo.MRFInventoryBatches 
            SET TotalWeightKg = TotalWeightKg + @WeightKg, LastUpdated = SYSDATETIME()
            WHERE CategoryId = @CategoryId AND BatchStatus = 'ACCUMULATING';
          ELSE
            INSERT INTO dbo.MRFInventoryBatches (BatchId, CategoryId, TotalWeightKg, BatchStatus, CreatedAt, LastUpdated)
            VALUES (NEWID(), @CategoryId, @WeightKg, 'ACCUMULating', SYSDATETIME(), SYSDATETIME());
        `);
      }

      // 4. Update PreListing Status to Verified & Accepted
      await new sql.Request(transaction)
        .input('PreListingId', sql.UniqueIdentifier, preListingId)
        .input('InspectorId', sql.UniqueIdentifier, inspectorId)
        .input('TotalWeight', sql.Decimal(10, 2), totalActualWeight)
        .input('TotalTokens', sql.Decimal(10, 2), totalEstimatedTokens)
        .query(`
          UPDATE dbo.WastePreListings
          SET Status = 'VERIFIED_ACCEPTED',
              EstimatedTotalWeightKg = @TotalWeight,
              EstimatedTokensYield = @TotalTokens,
              ApprovedById = @InspectorId
          WHERE PreListingId = @PreListingId
        `);

      await transaction.commit();

      return NextResponse.json({
        success: true,
        message: 'MRF physical inspection logged successfully. Awaiting Admin approval for token release.',
      });
    } catch (txError) {
      await transaction.rollback();
      throw txError;
    }
  } catch (error) {
    console.error('Inspection submission failed:', error);
    return NextResponse.json({ success: false, message: 'Failed to process inspection submission.' }, { status: 500 });
  }
}