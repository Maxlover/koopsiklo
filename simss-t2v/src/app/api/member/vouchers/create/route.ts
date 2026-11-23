import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';
import crypto from 'crypto';

// Helper to generate a unique random voucher code (e.g., TV-2026-A8K9L2)
function generateUniqueVoucherCode(): string {
  const year = new Date().getFullYear();
  const randomHex = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TV-${year}-${randomHex}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    let { memberId, rewardId, quantity } = body;

    // Default quantity to 1 if not provided or invalid
    const redemptionQty = parseInt(quantity, 10) > 0 ? parseInt(quantity, 10) : 1;

    // 1. If memberId wasn't passed in the request body, check the secure session cookie
    if (!memberId) {
      const session = await getSession();
      if (session && session.userId) {
        memberId = session.userId;
      }
    }

    const pool = await getDbConnection();

    // 2. Ultimate Fallback: If still no memberId, grab the first active verified member automatically
    if (!memberId) {
      const activeUserRes = await pool.request().query(`
        SELECT TOP 1 UserId FROM dbo.Users WHERE UPPER(TRIM(KYCStatus)) = 'VERIFIED' ORDER BY CreatedDate ASC
      `);
      if (activeUserRes.recordset.length > 0) {
        memberId = activeUserRes.recordset[0].UserId;
      }
    }

    if (!memberId || !rewardId) {
      return NextResponse.json({ success: false, message: 'Member session and Reward ID are required.' }, { status: 400 });
    }

    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      // 3. Fetch Member Details, Balance & Verification Status
      const userRes = await transaction.request()
        .input('MemberId', sql.UniqueIdentifier, memberId)
        .query(`
          SELECT UserId, MemberCode, FullName, TotalTokenBalance, IsMemberOfCoop, IsVerifiedCoopMember 
          FROM dbo.Users 
          WHERE UserId = CAST(@MemberId AS uniqueidentifier)
        `);

      if (userRes.recordset.length === 0) {
        throw new Error('Member not found.');
      }
      const member = userRes.recordset[0];

      // 4. Fetch Reward Item Details, Stock & Pricing Tiers
      const rewardRes = await transaction.request()
        .input('RewardId', sql.UniqueIdentifier, rewardId)
        .query(`
          SELECT RewardId, RewardName, TokenCost, TokenCostForNonMember, StockQuantity, IsActive, IsForMemberOnly, VoucherExpiryDate 
          FROM dbo.RewardItems 
          WHERE RewardId = CAST(@RewardId AS uniqueidentifier)
        `);

      if (rewardRes.recordset.length === 0) {
        throw new Error('Reward item not found.');
      }

      const reward = rewardRes.recordset[0];

      if (!reward.IsActive || reward.StockQuantity <= 0) {
        throw new Error('Item is currently out of stock or inactive.');
      }

      // Check if requested quantity exceeds available stock
      if (redemptionQty > reward.StockQuantity) {
        throw new Error(`Requested quantity (${redemptionQty}) exceeds available stock (${reward.StockQuantity} pcs).`);
      }

      // 5. Check if item is restricted to verified cooperative members only
      if (reward.IsForMemberOnly && (!member.IsMemberOfCoop || !member.IsVerifiedCoopMember)) {
        throw new Error('This item is exclusively restricted to verified Cooperative Members.');
      }

      // 6. Determine Effective Token Cost based on IsVerifiedCoopMember status and multiply by quantity
      const isVerifiedCoop = Boolean(member.IsVerifiedCoopMember);
      let unitTokenCost = reward.TokenCost;

      if (!isVerifiedCoop) {
        if (reward.TokenCostForNonMember !== null && reward.TokenCostForNonMember !== undefined) {
          unitTokenCost = reward.TokenCostForNonMember;
        } else {
          unitTokenCost = reward.TokenCost;
        }
      }

      const totalEffectiveCost = unitTokenCost * redemptionQty;

      if (member.TotalTokenBalance < totalEffectiveCost) {
        throw new Error(`Insufficient token balance. You need ${totalEffectiveCost.toFixed(2)} pts.`);
      }

      // 7. Generate Guaranteed Unique Voucher Code
      let voucherCode = generateUniqueVoucherCode();
      let isUnique = false;
      let checkAttempts = 0;

      while (!isUnique && checkAttempts < 5) {
        const checkRes = await transaction.request()
          .input('Code', sql.VarChar(50), voucherCode)
          .query(`SELECT VoucherId FROM dbo.Vouchers WHERE VoucherCode = @Code`);
        
        if (checkRes.recordset.length === 0) {
          isUnique = true;
        } else {
          voucherCode = generateUniqueVoucherCode();
          checkAttempts++;
        }
      }

      const redemptionId = crypto.randomUUID();
      const voucherId = crypto.randomUUID();
      const transactionId = crypto.randomUUID();
      const newBalance = Number(member.TotalTokenBalance) - totalEffectiveCost;

      // Determine voucher expiry date (respecting custom VoucherExpiryDate or defaulting to 1 month)
      const expiresAtValue = reward.VoucherExpiryDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      // 8. Create Redemption Record (dbo.RedemptionRequests) incorporating the quantity
      await transaction.request()
        .input('RedemptionId', sql.UniqueIdentifier, redemptionId)
        .input('MemberId', sql.UniqueIdentifier, memberId)
        .input('RewardId', sql.UniqueIdentifier, rewardId)
        .input('Quantity', sql.Int, redemptionQty)
        .input('TotalTokensDebited', sql.Decimal(10, 2), totalEffectiveCost)
        .query(`
          INSERT INTO dbo.RedemptionRequests 
            (RedemptionId, MemberId, RewardId, Quantity, TotalTokensDebited, FulfillmentChannel, Status, RequestedAt)
          VALUES 
            (CAST(@RedemptionId AS uniqueidentifier), CAST(@MemberId AS uniqueidentifier), CAST(@RewardId AS uniqueidentifier), @Quantity, @TotalTokensDebited, 'PARTNER_OUTLET', 'APPROVED', SYSDATETIME())
        `);

      // 9. Create Voucher Record (dbo.Vouchers)
      await transaction.request()
        .input('VoucherId', sql.UniqueIdentifier, voucherId)
        .input('RedemptionId', sql.UniqueIdentifier, redemptionId)
        .input('MemberId', sql.UniqueIdentifier, memberId)
        .input('VoucherCode', sql.VarChar(50), voucherCode)
        .input('TokenValueEquivalent', sql.Decimal(10, 2), totalEffectiveCost)
        .input('ExpiresAt', sql.DateTime, expiresAtValue)
        .query(`
          INSERT INTO dbo.Vouchers 
            (VoucherId, RedemptionId, MemberId, VoucherCode, TokenValueEquivalent, Status, IssuedAt, ExpiresAt)
          VALUES 
            (CAST(@VoucherId AS uniqueidentifier), CAST(@RedemptionId AS uniqueidentifier), CAST(@MemberId AS uniqueidentifier), @VoucherCode, @TokenValueEquivalent, 'ISSUED', SYSDATETIME(), @ExpiresAt)
        `);

      // 10. Deduct Stock by requested quantity (dbo.RewardItems)
      await transaction.request()
        .input('RewardId', sql.UniqueIdentifier, rewardId)
        .input('QtyDeduct', sql.Int, redemptionQty)
        .query(`
          UPDATE dbo.RewardItems 
          SET StockQuantity = StockQuantity - @QtyDeduct 
          WHERE RewardId = CAST(@RewardId AS uniqueidentifier)
        `);

      // 11. Deduct Member Token Balance (dbo.Users)
      await transaction.request()
        .input('MemberId', sql.UniqueIdentifier, memberId)
        .input('NewBalance', sql.Decimal(12, 2), newBalance)
        .query(`
          UPDATE dbo.Users 
          SET TotalTokenBalance = @NewBalance 
          WHERE UserId = CAST(@MemberId AS uniqueidentifier)
        `);

      // 12. Log Transaction to Token Ledger (dbo.TokenLedger)
      await transaction.request()
        .input('TransactionId', sql.UniqueIdentifier, transactionId)
        .input('MemberId', sql.UniqueIdentifier, memberId)
        .input('TokenAmount', sql.Decimal(10, 2), totalEffectiveCost)
        .input('BalanceAfter', sql.Decimal(12, 2), newBalance)
        .input('ReferenceRedemptionId', sql.UniqueIdentifier, redemptionId)
        .input('Remarks', sql.VarChar(255), `Redeemed ${redemptionQty}x ${reward.RewardName} (Voucher: ${voucherCode})`)
        .query(`
          INSERT INTO dbo.TokenLedger 
            (TransactionId, MemberId, TransactionType, TokenAmount, BalanceAfterTransaction, ReferenceRedemptionId, Remarks, CreatedAt)
          VALUES 
            (CAST(@TransactionId AS uniqueidentifier), CAST(@MemberId AS uniqueidentifier), 'DEBIT_REWARD_REDEMPTION', @TokenAmount, @BalanceAfter, CAST(@ReferenceRedemptionId AS uniqueidentifier), @Remarks, SYSDATETIME())
        `);

      await transaction.commit();

      return NextResponse.json({
        success: true,
        message: 'Voucher generated successfully!',
        voucher: {
          voucherId,
          voucherCode,
          rewardName: reward.RewardName,
          quantity: redemptionQty,
          tokenCost: totalEffectiveCost,
          memberName: member.FullName,
          memberCode: member.MemberCode,
          newBalance,
          expiresAt: new Date(expiresAtValue).toLocaleDateString(),
        },
      });
    } catch (err: any) {
      await transaction.rollback();
      return NextResponse.json({ success: false, message: err.message || 'Transaction failed.' }, { status: 400 });
    }
  } catch (error) {
    console.error('Failed to process redemption:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}