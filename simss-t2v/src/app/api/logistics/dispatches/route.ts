import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const pool = await getDbConnection();

    // Verify user exists and has WasteBuyer role
    const userRes = await pool
      .request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`
        SELECT TRIM(r.RoleName) AS roleName
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const roleName = userRes.recordset[0]?.roleName;
    if (!roleName) {
      return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
    }

    if (roleName !== 'WasteBuyer') {
      return NextResponse.json(
        { success: false, message: 'Access Denied: Requires WasteBuyer role.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const categoryName = typeof body.categoryName === 'string' ? body.categoryName.trim() : '';
    const buyerName = typeof body.buyerName === 'string' ? body.buyerName.trim() : '';
    const weightKg = Number(body.weightKg);
    const pricePerKg = Number(body.pricePerKg);
    const vehiclePlateNo =
      typeof body.vehiclePlateNo === 'string' && body.vehiclePlateNo.trim()
        ? body.vehiclePlateNo.trim()
        : null;

    if (
      !categoryName ||
      !buyerName ||
      !Number.isFinite(weightKg) ||
      weightKg <= 0 ||
      !Number.isFinite(pricePerKg) ||
      pricePerKg <= 0
    ) {
      return NextResponse.json(
        {
          success: false,
          message: 'Category, buyer name, positive weight, and positive price per kg are required.',
        },
        { status: 400 }
      );
    }

    const totalAmount = Number((weightKg * pricePerKg).toFixed(2));
    const dispatchCode = `DISP-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`;

    const transaction = new sql.Transaction(pool);
    await transaction.begin();

    try {
      // Check current net available weight for this category
      const checkReq = new sql.Request(transaction);
      checkReq.input('CategoryName', sql.NVarChar(100), categoryName);

      const availRes = await checkReq.query(`
        SELECT TOP 1
          c.CategoryId,
          TRIM(c.CategoryName) AS CategoryName,
          ISNULL((
            SELECT SUM(s.ActualWeightKg)
            FROM dbo.WasteSubmissions s
            WHERE s.CategoryId = c.CategoryId
              AND (
                UPPER(TRIM(ISNULL(s.AdminApprovalStatus, ''))) = 'APPROVED'
                OR UPPER(TRIM(ISNULL(s.Status, ''))) IN ('APPROVED', 'VERIFIED_ACCEPTED')
              )
          ), 0.00) - ISNULL((
            SELECT SUM(d.WeightKg)
            FROM dbo.SalesDispatches d
            WHERE UPPER(TRIM(d.CategoryName)) = UPPER(TRIM(c.CategoryName))
          ), 0.00) AS AvailableWeightKg
        FROM dbo.WasteCategories c
        WHERE UPPER(TRIM(c.CategoryName)) = UPPER(TRIM(@CategoryName))
      `);

      if (availRes.recordset.length === 0) {
        await transaction.rollback();
        return NextResponse.json(
          { success: false, message: `Category "${categoryName}" not found.` },
          { status: 404 }
        );
      }

      const availableWeight = Number(availRes.recordset[0].AvailableWeightKg ?? 0);
      if (weightKg > availableWeight) {
        await transaction.rollback();
        return NextResponse.json(
          {
            success: false,
            message: `Dispatch weight (${weightKg.toFixed(2)} kg) exceeds available stock (${availableWeight.toFixed(2)} kg).`,
          },
          { status: 400 }
        );
      }

      const insertReq = new sql.Request(transaction);
      insertReq.input('DispatchCode', sql.VarChar(50), dispatchCode);
      insertReq.input('BuyerName', sql.NVarChar(150), buyerName);
      insertReq.input('CategoryName', sql.NVarChar(100), availRes.recordset[0].CategoryName);
      insertReq.input('WeightKg', sql.Decimal(10, 2), weightKg);
      insertReq.input('PricePerKg', sql.Decimal(10, 2), pricePerKg);
      insertReq.input('TotalAmount', sql.Decimal(12, 2), totalAmount);
      insertReq.input('VehiclePlateNo', sql.VarChar(50), vehiclePlateNo);

      await insertReq.query(`
        INSERT INTO dbo.SalesDispatches
          (DispatchId, DispatchCode, BuyerName, CategoryName, WeightKg, PricePerKg, TotalAmount, VehiclePlateNo, DispatchDate)
        VALUES
          (NEWID(), @DispatchCode, @BuyerName, @CategoryName, @WeightKg, @PricePerKg, @TotalAmount, @VehiclePlateNo, SYSDATETIME())
      `);

      await transaction.commit();

      return NextResponse.json({
        success: true,
        dispatchCode,
        totalAmount,
        remainingWeightKg: Number((availableWeight - weightKg).toFixed(2)),
        message: 'Dispatch recorded successfully.',
      });
    } catch (err) {
      await transaction.rollback();
      throw err;
    }
  } catch (error: unknown) {
    console.error('Failed to record dispatch:', error);
    const message = error instanceof Error ? error.message : 'Internal Server Error';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}