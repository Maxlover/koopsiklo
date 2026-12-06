import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

async function verifyWasteBuyerSession() {
  const session = await getSession();
  if (!session || !session.userId) {
    return { authorized: false as const, status: 401, message: 'Unauthorized session.' };
  }

  const pool = await getDbConnection();
  const result = await pool
    .request()
    .input('UserId', sql.UniqueIdentifier, session.userId)
    .query(`
      SELECT 
        u.UserId AS userId,
        TRIM(u.MemberCode) AS memberCode,
        TRIM(u.FullName) AS fullName,
        TRIM(u.Email) AS email,
        TRIM(u.PhoneNumber) AS phoneNumber,
        u.Picture AS picture,
        TRIM(r.RoleName) AS roleName
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
      WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
    `);

  const user = result.recordset[0];
  if (!user) {
    return { authorized: false as const, status: 404, message: 'User not found.' };
  }

  if (user.roleName !== 'WasteBuyer') {
    return { authorized: false as const, status: 403, message: 'Access Denied: Requires WasteBuyer role.' };
  }

  return { authorized: true as const, pool, user };
}

export async function GET() {
  try {
    const auth = await verifyWasteBuyerSession();
    if (!auth.authorized) {
      return NextResponse.json({ success: false, message: auth.message }, { status: auth.status });
    }

    const pool = auth.pool;

    // 1. Compute available warehouse stock from approved/verified submissions minus dispatches
    const stockRes = await pool.request().query(`
      WITH ApprovedByCategory AS (
        SELECT
          s.CategoryId,
          ISNULL(SUM(s.ActualWeightKg), 0.00) AS ApprovedWeightKg,
          MAX(s.SubmittedAt) AS LastSubmissionAt
        FROM dbo.WasteSubmissions s
        WHERE UPPER(TRIM(ISNULL(s.AdminApprovalStatus, ''))) = 'APPROVED'
           OR UPPER(TRIM(ISNULL(s.Status, ''))) IN ('APPROVED', 'VERIFIED_ACCEPTED')
        GROUP BY s.CategoryId
      ),
      DispatchedByCategory AS (
        SELECT
          UPPER(TRIM(d.CategoryName)) AS NormalizedCategory,
          ISNULL(SUM(d.WeightKg), 0.00) AS DispatchedWeightKg,
          MAX(d.DispatchDate) AS LastDispatchAt
        FROM dbo.SalesDispatches d
        GROUP BY UPPER(TRIM(d.CategoryName))
      )
      SELECT 
        ROW_NUMBER() OVER (ORDER BY c.CategoryName) AS inventoryId,
        TRIM(c.CategoryName) AS categoryName,
        CASE
          WHEN (ISNULL(a.ApprovedWeightKg, 0.00) - ISNULL(x.DispatchedWeightKg, 0.00)) < 0
          THEN 0.00
          ELSE (ISNULL(a.ApprovedWeightKg, 0.00) - ISNULL(x.DispatchedWeightKg, 0.00))
        END AS totalWeightKg,
        COALESCE(
          CASE
            WHEN a.LastSubmissionAt IS NULL THEN x.LastDispatchAt
            WHEN x.LastDispatchAt IS NULL THEN a.LastSubmissionAt
            WHEN a.LastSubmissionAt > x.LastDispatchAt THEN a.LastSubmissionAt
            ELSE x.LastDispatchAt
          END,
          GETDATE()
        ) AS lastUpdated
      FROM dbo.WasteCategories c
      LEFT JOIN ApprovedByCategory a ON a.CategoryId = c.CategoryId
      LEFT JOIN DispatchedByCategory x ON x.NormalizedCategory = UPPER(TRIM(c.CategoryName))
      ORDER BY c.CategoryName ASC
    `);

    // 2. Fetch sales dispatches audit log from dbo.SalesDispatches
    const dispatchesRes = await pool.request().query(`
      SELECT 
        DispatchId AS dispatchId,
        TRIM(DispatchCode) AS dispatchCode,
        TRIM(BuyerName) AS buyerName,
        TRIM(CategoryName) AS categoryName,
        ISNULL(WeightKg, 0) AS weightKg,
        ISNULL(PricePerKg, 0) AS pricePerKg,
        ISNULL(TotalAmount, 0) AS totalAmount,
        TRIM(VehiclePlateNo) AS vehiclePlateNo,
        DispatchDate AS dispatchDate
      FROM dbo.SalesDispatches
      ORDER BY DispatchDate DESC
    `);

    const warehouseStock = stockRes.recordset || [];
    const salesDispatches = dispatchesRes.recordset || [];

    const totalStockCategories = warehouseStock.length;
    const totalCommercialRevenue = salesDispatches.reduce((acc, d) => acc + Number(d.totalAmount || 0), 0);
    const dispatchedOfftakerVolumeKg = salesDispatches.reduce((acc, d) => acc + Number(d.weightKg || 0), 0);

    return NextResponse.json({
      success: true,
      user: auth.user,
      summary: {
        totalStockCategories,
        totalCommercialRevenue,
        dispatchedOfftakerVolumeKg,
      },
      warehouseStock,
      salesDispatches,
    });
  } catch (error) {
    console.error('Failed to fetch logistics data:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}