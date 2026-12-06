import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const code = body.voucherCode;

    if (!code) {
      return NextResponse.json(
        { success: false, message: 'Voucher code is required.' },
        { status: 400 }
      );
    }

    const pool = await getDbConnection();
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      // 1. Check if voucher exists and is currently ISSUED
      const checkRes = await new sql.Request(transaction)
        .input('VoucherCode', sql.VarChar, code.trim().toUpperCase())
        .query(`
          SELECT 
            VoucherId,
            Status,
            TokenValueEquivalent
          FROM dbo.Vouchers
          WHERE VoucherCode = @VoucherCode
        `);

      const voucher = checkRes.recordset[0];

      if (!voucher) {
        await transaction.rollback();
        return NextResponse.json(
          { success: false, message: 'Voucher code not found in database.' },
          { status: 404 }
        );
      }

      if (voucher.Status === 'REDEEMED') {
        await transaction.rollback();
        return NextResponse.json(
          { success: false, message: 'Voucher has already been redeemed and settled.' },
          { status: 400 }
        );
      }

      if (voucher.Status !== 'ISSUED') {
        await transaction.rollback();
        return NextResponse.json(
          { success: false, message: `Voucher is currently ${voucher.Status} and cannot be redeemed.` },
          { status: 400 }
        );
      }

      // 2. Update Voucher Status to REDEEMED
      await new sql.Request(transaction)
        .input('VoucherId', sql.UniqueIdentifier, voucher.VoucherId)
        .query(`
          UPDATE dbo.Vouchers
          SET Status = 'REDEEMED',
              RedeemedAt = SYSDATETIME()
          WHERE VoucherId = CAST(@VoucherId AS uniqueidentifier)
        `);

      // 3. Update corresponding RedemptionRequest status to FULFILLED if applicable
      await new sql.Request(transaction)
        .input('VoucherId', sql.UniqueIdentifier, voucher.VoucherId)
        .query(`
          UPDATE rr
          SET rr.Status = 'FULFILLED',
              rr.ProcessedAt = SYSDATETIME()
          FROM dbo.RedemptionRequests rr
          INNER JOIN dbo.Vouchers v ON v.RedemptionId = rr.RedemptionId
          WHERE v.VoucherId = CAST(@VoucherId AS uniqueidentifier)
        `);

      await transaction.commit();

      return NextResponse.json({
        success: true,
        message: 'Voucher successfully verified and settled!',
        voucherId: voucher.VoucherId,
      });

    } catch (txError) {
      await transaction.rollback();
      throw txError;
    }
  } catch (error: any) {
    console.error('Failed to verify and settle voucher:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Internal Server Error' },
      { status: 500 }
    );
  }
}