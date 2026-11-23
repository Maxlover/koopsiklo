import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { preListingId, items } = body;

    if (!preListingId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, message: 'PreListing ID and verified item list are required.' }, { status: 400 });
    }

    const pool = await getDbConnection();
    const transaction = pool.transaction();
    await transaction.begin();

    try {
      // 1. Fetch MemberId from PreListing
      const listingRes = await transaction.request()
        .input('PreListingId', preListingId)
        .query("SELECT MemberId FROM dbo.WastePreListings WHERE PreListingId = CAST(@PreListingId AS uniqueidentifier)");

      if (listingRes.recordset.length === 0) {
        await transaction.rollback();
        return NextResponse.json({ success: false, message: 'Pre-listing record not found.' }, { status: 404 });
      }

      const memberId = listingRes.recordset[0].MemberId;

      // 2. Fetch a valid Inspector/User ID
      const inspectorRes = await transaction.request()
        .query('SELECT TOP 1 UserId FROM dbo.Users ORDER BY CreatedDate ASC');
      
      const inspectorId = inspectorRes.recordset[0]?.UserId || memberId;

      let totalEstimatedTokens = 0;
      let totalActualWeight = 0;

      // 3. Loop & process each category item automatically
      for (const item of items) {
        const { categoryId, actualWeightKg, isExtraItem, preListingItemId } = item;
        const weight = Number(actualWeightKg || 0);
        totalActualWeight += weight;

        // Fetch multiplier
        const catRes = await transaction.request()
          .input('CategoryId', categoryId)
          .query("SELECT TokenMultiplierPerKg FROM dbo.WasteCategories WHERE CategoryId = CAST(@CategoryId AS uniqueidentifier)");

        const multiplier = catRes.recordset[0]?.TokenMultiplierPerKg || 1.00;
        const tokensEarned = weight * Number(multiplier);
        totalEstimatedTokens += tokensEarned;

        if (isExtraItem) {
          // Insert unlisted extra item dynamically on inspection
          await transaction.request()
            .input('PreListingId', preListingId)
            .input('CategoryId', categoryId)
            .input('Weight', sql.Decimal(10, 2), weight)
            .input('Tokens', sql.Decimal(10, 2), tokensEarned)
            .query(`
              INSERT INTO dbo.WastePreListingItems (PreListingItemId, PreListingId, CategoryId, EstimatedWeightKg, EstimatedTokens, ComplianceSelfCheck)
              VALUES (NEWID(), '${preListingId}', '${categoryId}', @Weight, @Tokens, 1)
            `);
        } else if (preListingItemId) {
          // Update existing pre-listed item with verified scale weight
          await transaction.request()
            .input('ItemId', preListingItemId)
            .input('ActualWeight', sql.Decimal(10, 2), weight)
            .input('Tokens', sql.Decimal(10, 2), tokensEarned)
            .query(`
              UPDATE dbo.WastePreListingItems
              SET EstimatedWeightKg = @ActualWeight, EstimatedTokens = @Tokens
              WHERE PreListingItemId = CAST(@ItemId AS uniqueidentifier)
            `);
        }

        // Insert into dbo.WasteSubmissions with AdminApprovalStatus = 'PENDING' (Gate A)
        await transaction.request()
          .input('ActualWeightKg', sql.Decimal(10, 2), weight)
          .input('TokensEarned', sql.Decimal(10, 2), tokensEarned)
          .query(`
            INSERT INTO dbo.WasteSubmissions 
              (SubmissionId, PreListingId, MemberId, InspectorId, CategoryId, ActualWeightKg, TokensEarned, Status, AdminApprovalStatus, SubmittedAt)
            VALUES 
              (NEWID(), '${preListingId}', '${memberId}', '${inspectorId}', '${categoryId}', @ActualWeightKg, @TokensEarned, 'APPROVED', 'PENDING', SYSDATETIME())
          `);

        // Automatically accumulate physical stock into MRFInventoryBatches
        await transaction.request()
          .input('CategoryId', categoryId)
          .input('WeightKg', sql.Decimal(10, 2), weight)
          .query(`
            IF EXISTS (SELECT 1 FROM dbo.MRFInventoryBatches WHERE CategoryId = '${categoryId}' AND BatchStatus = 'ACCUMULATING')
              UPDATE dbo.MRFInventoryBatches 
              SET TotalWeightKg = TotalWeightKg + @WeightKg, LastUpdated = SYSDATETIME()
              WHERE CategoryId = '${categoryId}' AND BatchStatus = 'ACCUMULATING';
            ELSE
              INSERT INTO dbo.MRFInventoryBatches (BatchId, CategoryId, TotalWeightKg, BatchStatus, CreatedAt, LastUpdated)
              VALUES (NEWID(), '${categoryId}', @WeightKg, 'ACCUMULATING', SYSDATETIME(), SYSDATETIME());
          `);
      }

      // 4. Mark PreListing as Awaiting Admin Approval (Gate B)
      await transaction.request()
        .input('TotalWeight', sql.Decimal(10, 2), totalActualWeight)
        .input('TotalTokens', sql.Decimal(10, 2), totalEstimatedTokens)
        .query(`
          UPDATE dbo.WastePreListings 
          SET Status = 'PENDING_ADMIN_APPROVAL',
              EstimatedTotalWeightKg = @TotalWeight,
              EstimatedTokensYield = @TotalTokens
          WHERE PreListingId = '${preListingId}'
        `);

      await transaction.commit();

      return NextResponse.json({
        success: true,
        estimatedTokens: totalEstimatedTokens,
        message: 'MRF inspection logged successfully! Awaiting Admin approval for token release.',
      });
    } catch (err: any) {
      await transaction.rollback();
      console.error('Transaction rollback error:', err);
      return NextResponse.json({ success: false, message: err.message || 'Database transaction failed.' }, { status: 500 });
    }
  } catch (error: any) {
    console.error('Inspection API fatal error:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}