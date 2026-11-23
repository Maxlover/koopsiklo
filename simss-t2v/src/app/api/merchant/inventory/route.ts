import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

// GET: Load inventory items and metric counters for any authenticated session
export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const pool = await getDbConnection();

    // Fetch user details for contextual display if needed
    const userResult = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`
        SELECT 
          u.UserId AS userId,
          TRIM(u.MemberCode) AS memberCode,
          TRIM(u.FullName) AS fullName,
          TRIM(r.RoleName) AS roleName
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const user = userResult.recordset[0];
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }

    const isManager = user.roleName === 'MerchantInventoryManager';
    
    // Explicitly alias all columns to match frontend camelCase interfaces
    const itemsQuery = isManager 
      ? `SELECT 
          RewardId AS rewardId,
          TRIM(RewardName) AS rewardName,
          TRIM(RewardType) AS rewardType,
          ISNULL(TokenCost, 0) AS tokenCost,
          TokenCostForNonMember AS tokenCostForNonMember,
          VoucherExpiryDate AS voucherExpiryDate,
          ISNULL(IsForMemberOnly, 0) AS isForMemberOnly,
          ISNULL(StockQuantity, 0) AS stockQuantity,
          ISNULL(IsActive, 1) AS isActive,
          ImageUrl AS imageUrl,
          FORMAT(CreatedDate, 'MM/dd/yyyy') AS createdDate
        FROM dbo.RewardItems 
        ORDER BY CreatedDate DESC`
      : `SELECT 
          RewardId AS rewardId,
          TRIM(RewardName) AS rewardName,
          TRIM(RewardType) AS rewardType,
          ISNULL(TokenCost, 0) AS tokenCost,
          TokenCostForNonMember AS tokenCostForNonMember,
          VoucherExpiryDate AS voucherExpiryDate,
          ISNULL(IsForMemberOnly, 0) AS isForMemberOnly,
          ISNULL(StockQuantity, 0) AS stockQuantity,
          ISNULL(IsActive, 1) AS isActive,
          ImageUrl AS imageUrl,
          FORMAT(CreatedDate, 'MM/dd/yyyy') AS createdDate
        FROM dbo.RewardItems
        WHERE IsActive = 1 AND StockQuantity > 0
        ORDER BY CreatedDate DESC`;

    const itemsRes = await pool.request().query(itemsQuery);

    let metrics = { totalFulfilledScans: 0, totalReimbursementPts: 0 };
    if (isManager) {
      const metricsRes = await pool.request().query(`
        SELECT 
          COUNT(VoucherId) AS totalFulfilledScans,
          ISNULL(SUM(TokenValueEquivalent), 0) AS totalReimbursementPts
        FROM dbo.Vouchers
        WHERE UPPER(TRIM(Status)) = 'REDEEMED'
      `);
      metrics = metricsRes.recordset[0] || metrics;
    }

    return NextResponse.json({
      success: true,
      user,
      items: itemsRes.recordset || [],
      totalCatalogItems: itemsRes.recordset?.length || 0,
      totalFulfilledScans: metrics.totalFulfilledScans,
      totalReimbursementPts: metrics.totalReimbursementPts,
    });
  } catch (error) {
    console.error('Failed to fetch inventory catalog:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

// POST: Add New Reward Item or Update Existing Item (Strictly Manager Only)
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const pool = await getDbConnection();
    const roleResult = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`
        SELECT TRIM(r.RoleName) AS roleName
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    if (roleResult.recordset[0]?.roleName !== 'MerchantInventoryManager') {
      return NextResponse.json({ success: false, message: 'Access Denied: Requires MerchantInventoryManager role.' }, { status: 403 });
    }

    const body = await request.json();
    const {
      rewardId,
      rewardName,
      rewardType,
      tokenCost,
      tokenCostForNonMember,
      voucherExpiryDate,
      isForMemberOnly,
      stockQuantity,
      isActive,
      imageUrl,
      action,
    } = body;

    if (action === 'TOGGLE_STATUS') {
      await pool.request()
        .input('RewardId', sql.UniqueIdentifier, rewardId)
        .input('IsActive', sql.Bit, isActive ? 1 : 0)
        .query(`UPDATE dbo.RewardItems SET IsActive = @IsActive WHERE RewardId = CAST(@RewardId AS uniqueidentifier)`);

      return NextResponse.json({ success: true, message: 'Status updated.' });
    }

    // SERVER-SIDE VALIDATION: Check for duplicity on RewardName and RewardType
    const duplicateCheckRequest = pool.request()
      .input('RewardName', sql.VarChar(150), rewardName?.trim())
      .input('RewardType', sql.VarChar(50), rewardType?.trim());

    let duplicateQuery = `
      SELECT COUNT(*) AS duplicateCount 
      FROM dbo.RewardItems 
      WHERE LOWER(LTRIM(RTRIM(RewardName))) = LOWER(LTRIM(RTRIM(@RewardName)))
        AND LOWER(LTRIM(RTRIM(RewardType))) = LOWER(LTRIM(RTRIM(@RewardType)))
    `;

    if (rewardId) {
      duplicateCheckRequest.input('RewardId', sql.UniqueIdentifier, rewardId);
      duplicateQuery += ` AND RewardId != CAST(@RewardId AS uniqueidentifier)`;
    }

    const duplicateCheckResult = await duplicateCheckRequest.query(duplicateQuery);
    if (duplicateCheckResult.recordset[0].duplicateCount > 0) {
      return NextResponse.json(
        {
          success: false,
          message: `A reward item with the name "${rewardName.trim()}" under category "${rewardType}" already exists in the inventory.`,
        },
        { status: 400 }
      );
    }

    // SERVER-SIDE VALIDATION: Non-Member Cost must be strictly greater than Member Cost if provided
    const memberCost = parseFloat(tokenCost) || 0;
    const nonMemberCost = tokenCostForNonMember !== null && tokenCostForNonMember !== undefined && tokenCostForNonMember !== '' 
      ? parseFloat(tokenCostForNonMember) 
      : null;

    if (nonMemberCost !== null && nonMemberCost <= memberCost) {
      return NextResponse.json(
        { 
          success: false, 
          message: `Non-Member Cost (${nonMemberCost} pts) must be strictly greater than Member Cost (${memberCost} pts).` 
        }, 
        { status: 400 }
      );
    }

    if (rewardId) {
      await pool.request()
        .input('RewardId', sql.UniqueIdentifier, rewardId)
        .input('RewardName', sql.VarChar(150), rewardName)
        .input('RewardType', sql.VarChar(50), rewardType)
        .input('TokenCost', sql.Decimal(10, 2), memberCost)
        .input('TokenCostForNonMember', sql.Decimal(10, 2), nonMemberCost)
        .input('VoucherExpiryDate', sql.DateTime, voucherExpiryDate ? new Date(voucherExpiryDate) : null)
        .input('IsForMemberOnly', sql.Bit, isForMemberOnly ? 1 : 0)
        .input('StockQuantity', sql.Int, stockQuantity)
        .input('ImageUrl', sql.VarChar(sql.MAX), imageUrl || null)
        .query(`
          UPDATE dbo.RewardItems
          SET RewardName = @RewardName,
              RewardType = @RewardType,
              TokenCost = @TokenCost,
              TokenCostForNonMember = @TokenCostForNonMember,
              VoucherExpiryDate = ISNULL(@VoucherExpiryDate, DATEADD(month, 1, GETDATE())),
              IsForMemberOnly = @IsForMemberOnly,
              StockQuantity = @StockQuantity,
              ImageUrl = @ImageUrl
          WHERE RewardId = CAST(@RewardId AS uniqueidentifier)
        `);

      return NextResponse.json({ success: true, message: 'Reward details updated.' });
    } else {
      await pool.request()
        .input('RewardName', sql.VarChar(150), rewardName)
        .input('RewardType', sql.VarChar(50), rewardType)
        .input('TokenCost', sql.Decimal(10, 2), memberCost)
        .input('TokenCostForNonMember', sql.Decimal(10, 2), nonMemberCost)
        .input('VoucherExpiryDate', sql.DateTime, voucherExpiryDate ? new Date(voucherExpiryDate) : null)
        .input('IsForMemberOnly', sql.Bit, isForMemberOnly ? 1 : 0)
        .input('StockQuantity', sql.Int, stockQuantity)
        .input('ImageUrl', sql.VarChar(sql.MAX), imageUrl || null)
        .query(`
          INSERT INTO dbo.RewardItems (
            RewardId, RewardName, RewardType, TokenCost, TokenCostForNonMember, 
            VoucherExpiryDate, IsForMemberOnly, StockQuantity, IsActive, ImageUrl, CreatedDate
          )
          VALUES (
            NEWID(), @RewardName, @RewardType, @TokenCost, @TokenCostForNonMember, 
            ISNULL(@VoucherExpiryDate, DATEADD(month, 1, GETDATE())), @IsForMemberOnly, @StockQuantity, 1, @ImageUrl, SYSDATETIME()
          )
        `);

      return NextResponse.json({ success: true, message: 'New reward created successfully.' });
    }
  } catch (error) {
    console.error('Failed to update reward inventory:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}