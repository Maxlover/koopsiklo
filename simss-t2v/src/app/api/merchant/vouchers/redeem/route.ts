import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { voucherCode } = body;

    if (!voucherCode) {
      return NextResponse.json({ success: false, message: 'Voucher code is required.' }, { status: 400 });
    }

    const pool = await getDbConnection();
    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      // 1. Fetch Voucher and associated Redemption details
      const voucherRes = await transaction.request()
        .input('VoucherCode', sql.VarChar(50), voucherCode.trim())
        .query(`
          SELECT 
            v.VoucherId,
            v.RedemptionId,
            v.MemberId,
            v.TokenValueEquivalent,
            v.Status
          FROM dbo.Vouchers v
          WHERE v.VoucherCode = @VoucherCode
        `);

      if (voucherRes.recordset.length === 0) {
        throw new Error('Voucher code not found in database.');
      }

      const voucher = voucherRes.recordset[0];

      if (voucher.Status !== 'ISSUED') {
        throw new Error(`Voucher is already marked as ${voucher.Status}.`);
      }

      // 2. Update Voucher Status to REDEEMED
      await transaction.request()
        .input('VoucherId', sql.UniqueIdentifier, voucher.VoucherId)
        .query(`
          UPDATE dbo.Vouchers 
          SET Status = 'REDEEMED', RedeemedAt = SYSDATETIME() 
          WHERE VoucherId = CAST(@VoucherId AS uniqueidentifier)
        `);

      // 3. Update Redemption Request status to FULFILLED (matching CHECK constraint)
      if (voucher.RedemptionId) {
        await transaction.request()
          .input('RedemptionId', sql.UniqueIdentifier, voucher.RedemptionId)
          .query(`
            UPDATE dbo.RedemptionRequests 
            SET Status = 'FULFILLED' 
            WHERE RedemptionId = CAST(@RedemptionId AS uniqueidentifier)
          `);
      }

      await transaction.commit();

      return NextResponse.json({
        success: true,
        message: `Voucher ${voucherCode} successfully settled!`,
      });

    } catch (err: any) {
      await transaction.rollback();
      return NextResponse.json({ success: false, message: err.message || 'Settlement transaction failed.' }, { status: 400 });
    }
  } catch (error) {
    console.error('Merchant settlement error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}