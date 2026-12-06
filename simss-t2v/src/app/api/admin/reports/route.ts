import { NextRequest, NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';

//export const dynamic = 'force-dynamic';

export interface ActualWasteReportRow {
  periodLabel: string;
  categoryName: string;
  submissionsCount: number;
  actualWeightKg: number;
  tokensEarned: number;
  offtakerValuePhp: number;
  isForecast: boolean;
  confidenceLowKg?: number | null;
  confidenceHighKg?: number | null;
}

export interface GateAuditSummary {
  totalSubmissions: number;
  approvedCount: number;
  rejectedCount: number;
  pendingGateBCount: number;
  totalWeightKg: number;
  totalTokensEarned: number;
  avgTurnaroundHours: number;
}

export interface RejectionReasonRow {
  categoryName: string;
  submissionStatus: string;
  adminApprovalStatus: string;
  rejectionReason: string;
  rejectedCount: number;
  rejectedWeightKg: number;
}

export interface ReviewerAuditRow {
  inspectorName: string;
  adminApproverName: string;
  totalSubmissions: number;
  approvedCount: number;
  rejectedCount: number;
  pendingGateBCount: number;
  rejectionRatePct: number;
  avgTurnaroundHours: number;
}

export interface PendingGateBRow {
  submissionId: string;
  preListingCode: string;
  memberCode: string;
  memberName: string;
  inspectorName: string;
  categoryName: string;
  actualWeightKg: number;
  tokensEarned: number;
  status: string;
  adminApprovalStatus: string;
  submittedAt: string;
  hoursWaiting: number;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawMode = (searchParams.get('mode') ?? 'historical').trim();
    const mode: 'historical' | 'forecast' | 'approval-audit' =
      rawMode === 'forecast' || rawMode === 'approval-audit' ? rawMode : 'historical';
    const category = (searchParams.get('category') ?? 'All Categories').trim() || 'All Categories';
    const startPeriod = (searchParams.get('startPeriod') ?? '2026-01').trim();
    const endPeriod = (searchParams.get('endPeriod') ?? '2026-12').trim();
    const horizonMonths = Math.min(Math.max(Number(searchParams.get('horizonMonths') ?? 3), 1), 24);

    const pool = await getDbConnection();

    const categoriesRes = await pool.request().query(`
      SELECT DISTINCT CategoryName
      FROM dbo.WasteCategories
      WHERE CategoryName IS NOT NULL AND LTRIM(RTRIM(CategoryName)) <> ''
      ORDER BY CategoryName ASC;
    `);
    const categories: string[] = (categoriesRes.recordset ?? [])
      .map((r: { CategoryName?: string }) => r.CategoryName)
      .filter((name): name is string => Boolean(name));

    if (mode === 'approval-audit') {
      const rowsRes = await pool
        .request()
        .input('Category', sql.NVarChar(100), category)
        .input('StartPeriod', sql.VarChar(7), startPeriod)
        .input('EndPeriod', sql.VarChar(7), endPeriod)
        .query(`
          SELECT
            FORMAT(ws.SubmittedAt, 'yyyy-MM') + ' (' + COALESCE(NULLIF(UPPER(TRIM(ws.AdminApprovalStatus)), ''), 'PENDING') + ')' AS periodLabel,
            COALESCE(wc.CategoryName, 'Uncategorized') AS categoryName,
            COUNT(ws.SubmissionId) AS submissionsCount,
            CAST(COALESCE(SUM(ws.ActualWeightKg), 0) AS FLOAT) AS actualWeightKg,
            CAST(COALESCE(SUM(ws.TokensEarned), 0) AS FLOAT) AS tokensEarned,
            CAST(0 AS FLOAT) AS offtakerValuePhp,
            CAST(0 AS BIT) AS isForecast,
            CAST(NULL AS FLOAT) AS confidenceLowKg,
            CAST(NULL AS FLOAT) AS confidenceHighKg
          FROM dbo.WasteSubmissions ws
          LEFT JOIN dbo.WasteCategories wc ON wc.CategoryId = ws.CategoryId
          LEFT JOIN dbo.WastePreListings pl ON pl.PreListingId = ws.PreListingId
          WHERE FORMAT(ws.SubmittedAt, 'yyyy-MM') >= @StartPeriod
            AND FORMAT(ws.SubmittedAt, 'yyyy-MM') <= @EndPeriod
            AND (
              @Category = 'All Categories'
              OR wc.CategoryName = @Category
              OR (
                @Category = 'Pre-Listing / Compliance Rejected'
                AND UPPER(TRIM(COALESCE(pl.Status, ''))) LIKE '%REJECT%'
              )
            )
          GROUP BY
            FORMAT(ws.SubmittedAt, 'yyyy-MM'),
            COALESCE(NULLIF(UPPER(TRIM(ws.AdminApprovalStatus)), ''), 'PENDING'),
            wc.CategoryName
          ORDER BY periodLabel ASC, categoryName ASC;
        `);

      const summaryRes = await pool
        .request()
        .input('Category', sql.NVarChar(100), category)
        .input('StartPeriod', sql.VarChar(7), startPeriod)
        .input('EndPeriod', sql.VarChar(7), endPeriod)
        .query(`
          SELECT
            COUNT(*) AS totalSubmissions,
            SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'APPROVED'
                       OR UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('APPROVED', 'VERIFIED_ACCEPTED') THEN 1 ELSE 0 END) AS approvedCount,
            SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'REJECTED'
                       OR UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('REJECTED', 'PARTIALLY_REJECTED') THEN 1 ELSE 0 END) AS rejectedCount,
            SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'PENDING' THEN 1 ELSE 0 END) AS pendingGateBCount,
            CAST(COALESCE(SUM(ws.ActualWeightKg), 0) AS FLOAT) AS totalWeightKg,
            CAST(COALESCE(SUM(ws.TokensEarned), 0) AS FLOAT) AS totalTokensEarned,
            CAST(COALESCE(AVG(
              CASE WHEN ws.AdminApprovedAt IS NOT NULL AND ws.SubmittedAt IS NOT NULL
                   THEN DATEDIFF(MINUTE, ws.SubmittedAt, ws.AdminApprovedAt) / 60.0
              END
            ), 0) AS FLOAT) AS avgTurnaroundHours
          FROM dbo.WasteSubmissions ws
          LEFT JOIN dbo.WasteCategories wc ON wc.CategoryId = ws.CategoryId
          WHERE FORMAT(ws.SubmittedAt, 'yyyy-MM') >= @StartPeriod
            AND FORMAT(ws.SubmittedAt, 'yyyy-MM') <= @EndPeriod
            AND (@Category = 'All Categories' OR wc.CategoryName = @Category);
        `);

      const rejectionsRes = await pool
        .request()
        .input('Category', sql.NVarChar(100), category)
        .input('StartPeriod', sql.VarChar(7), startPeriod)
        .input('EndPeriod', sql.VarChar(7), endPeriod)
        .query(`
          SELECT
            COALESCE(wc.CategoryName, 'Uncategorized') AS categoryName,
            COALESCE(NULLIF(UPPER(TRIM(ws.Status)), ''), 'UNKNOWN') AS submissionStatus,
            COALESCE(NULLIF(UPPER(TRIM(ws.AdminApprovalStatus)), ''), 'PENDING') AS adminApprovalStatus,
            COALESCE(
              NULLIF(LTRIM(RTRIM(ws.AdminRejectionReason)), ''),
              NULLIF(LTRIM(RTRIM(ws.RejectionReason)), ''),
              'No Reason Recorded'
            ) AS rejectionReason,
            COUNT(*) AS rejectedCount,
            CAST(COALESCE(SUM(ws.ActualWeightKg), 0) AS FLOAT) AS rejectedWeightKg
          FROM dbo.WasteSubmissions ws
          LEFT JOIN dbo.WasteCategories wc ON wc.CategoryId = ws.CategoryId
          WHERE FORMAT(ws.SubmittedAt, 'yyyy-MM') >= @StartPeriod
            AND FORMAT(ws.SubmittedAt, 'yyyy-MM') <= @EndPeriod
            AND (@Category = 'All Categories' OR wc.CategoryName = @Category)
            AND (
              UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('REJECTED', 'PARTIALLY_REJECTED')
              OR UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'REJECTED'
            )
          GROUP BY
            wc.CategoryName,
            ws.Status,
            ws.AdminApprovalStatus,
            COALESCE(
              NULLIF(LTRIM(RTRIM(ws.AdminRejectionReason)), ''),
              NULLIF(LTRIM(RTRIM(ws.RejectionReason)), ''),
              'No Reason Recorded'
            )
          ORDER BY rejectedCount DESC, rejectedWeightKg DESC;
        `);

      const reviewersRes = await pool
        .request()
        .input('Category', sql.NVarChar(100), category)
        .input('StartPeriod', sql.VarChar(7), startPeriod)
        .input('EndPeriod', sql.VarChar(7), endPeriod)
        .query(`
          SELECT
            COALESCE(i.FullName, 'Unassigned Inspector') AS inspectorName,
            COALESCE(a.FullName, 'Pending / Unassigned') AS adminApproverName,
            COUNT(*) AS totalSubmissions,
            SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'APPROVED'
                       OR UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('APPROVED', 'VERIFIED_ACCEPTED') THEN 1 ELSE 0 END) AS approvedCount,
            SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'REJECTED'
                       OR UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('REJECTED', 'PARTIALLY_REJECTED') THEN 1 ELSE 0 END) AS rejectedCount,
            SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'PENDING' THEN 1 ELSE 0 END) AS pendingGateBCount,
            CAST(
              100.0 * SUM(CASE WHEN UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'REJECTED'
                                OR UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('REJECTED', 'PARTIALLY_REJECTED') THEN 1 ELSE 0 END)
              / NULLIF(COUNT(*), 0)
              AS FLOAT
            ) AS rejectionRatePct,
            CAST(COALESCE(AVG(
              CASE WHEN ws.AdminApprovedAt IS NOT NULL AND ws.SubmittedAt IS NOT NULL
                   THEN DATEDIFF(MINUTE, ws.SubmittedAt, ws.AdminApprovedAt) / 60.0
              END
            ), 0) AS FLOAT) AS avgTurnaroundHours
          FROM dbo.WasteSubmissions ws
          LEFT JOIN dbo.Users i ON i.UserId = ws.InspectorId
          LEFT JOIN dbo.Users a ON a.UserId = ws.AdminApprovedById
          LEFT JOIN dbo.WasteCategories wc ON wc.CategoryId = ws.CategoryId
          WHERE FORMAT(ws.SubmittedAt, 'yyyy-MM') >= @StartPeriod
            AND FORMAT(ws.SubmittedAt, 'yyyy-MM') <= @EndPeriod
            AND (@Category = 'All Categories' OR wc.CategoryName = @Category)
          GROUP BY i.FullName, a.FullName
          ORDER BY totalSubmissions DESC;
        `);

      const pendingRes = await pool
        .request()
        .input('Category', sql.NVarChar(100), category)
        .input('StartPeriod', sql.VarChar(7), startPeriod)
        .input('EndPeriod', sql.VarChar(7), endPeriod)
        .query(`
          SELECT TOP 100
            CAST(ws.SubmissionId AS VARCHAR(64)) AS submissionId,
            COALESCE(pl.PreListingCode, 'WALK-IN') AS preListingCode,
            COALESCE(m.MemberCode, 'N/A') AS memberCode,
            COALESCE(m.FullName, 'Unknown Member') AS memberName,
            COALESCE(i.FullName, 'Unassigned') AS inspectorName,
            COALESCE(wc.CategoryName, 'Uncategorized') AS categoryName,
            CAST(COALESCE(ws.ActualWeightKg, 0) AS FLOAT) AS actualWeightKg,
            CAST(COALESCE(ws.TokensEarned, 0) AS FLOAT) AS tokensEarned,
            COALESCE(ws.Status, 'PENDING') AS status,
            COALESCE(ws.AdminApprovalStatus, 'PENDING') AS adminApprovalStatus,
            ws.SubmittedAt AS submittedAt,
            DATEDIFF(HOUR, ws.SubmittedAt, GETDATE()) AS hoursWaiting
          FROM dbo.WasteSubmissions ws
          LEFT JOIN dbo.Users m ON m.UserId = ws.MemberId
          LEFT JOIN dbo.Users i ON i.UserId = ws.InspectorId
          LEFT JOIN dbo.WasteCategories wc ON wc.CategoryId = ws.CategoryId
          LEFT JOIN dbo.WastePreListings pl ON pl.PreListingId = ws.PreListingId
          WHERE UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'PENDING'
            AND FORMAT(ws.SubmittedAt, 'yyyy-MM') >= @StartPeriod
            AND FORMAT(ws.SubmittedAt, 'yyyy-MM') <= @EndPeriod
            AND (@Category = 'All Categories' OR wc.CategoryName = @Category)
          ORDER BY ws.SubmittedAt ASC;
        `);

      return NextResponse.json({
        success: true,
        source: 'live-db',
        categories,
        rows: (rowsRes.recordset ?? []) as ActualWasteReportRow[],
        auditSummary: (summaryRes.recordset?.[0] ?? null) as GateAuditSummary | null,
        rejections: (rejectionsRes.recordset ?? []) as RejectionReasonRow[],
        reviewerAudit: (reviewersRes.recordset ?? []) as ReviewerAuditRow[],
        pendingQueue: (pendingRes.recordset ?? []) as PendingGateBRow[],
      });
    }

    if (mode === 'forecast') {
      const spResult = await pool
        .request()
        .input('CategoryName', sql.NVarChar(100), category)
        .input('StartPeriod', sql.VarChar(7), startPeriod)
        .input('EndPeriod', sql.VarChar(7), endPeriod)
        .input('HorizonMonths', sql.Int, horizonMonths)
        .execute('dbo.sp_GetWasteForecastAndReports');

      return NextResponse.json({
        success: true,
        source: 'live-db',
        categories,
        rows: (spResult.recordset ?? []) as ActualWasteReportRow[],
      });
    }

    const histResult = await pool
      .request()
      .input('Category', sql.NVarChar(100), category)
      .input('StartPeriod', sql.VarChar(7), startPeriod)
      .input('EndPeriod', sql.VarChar(7), endPeriod)
      .query(`
        WITH OfftakerRates AS (
          SELECT
            mib.CategoryId,
            CAST(SUM(COALESCE(od.TotalDispatchValue, od.WeightDispatchedKg * od.AgreedPricePerKg)) AS FLOAT) AS TotalValue,
            CAST(SUM(COALESCE(od.WeightDispatchedKg, 0)) AS FLOAT) AS TotalWeight
          FROM dbo.OfftakerDispatches od
          INNER JOIN dbo.MRFInventoryBatches mib
            ON mib.BatchId = od.BatchId
          GROUP BY mib.CategoryId
        ),
        SalesRates AS (
          SELECT
            wc.CategoryId,
            CAST(SUM(COALESCE(sd.TotalAmount, sd.WeightKg * sd.PricePerKg)) AS FLOAT) AS TotalValue,
            CAST(SUM(COALESCE(sd.WeightKg, 0)) AS FLOAT) AS TotalWeight
          FROM dbo.SalesDispatches sd
          INNER JOIN dbo.WasteCategories wc
            ON wc.CategoryName = sd.CategoryName
          GROUP BY wc.CategoryId
        ),
        CategoryPriceRate AS (
          SELECT
            wc.CategoryId,
            CAST(
              CASE
                WHEN (COALESCE(orr.TotalWeight, 0) + COALESCE(sr.TotalWeight, 0)) > 0
                  THEN (COALESCE(orr.TotalValue, 0) + COALESCE(sr.TotalValue, 0))
                       / NULLIF(COALESCE(orr.TotalWeight, 0) + COALESCE(sr.TotalWeight, 0), 0)
                ELSE 0.0
              END
            AS FLOAT) AS RealizedPricePerKg
          FROM dbo.WasteCategories wc
          LEFT JOIN OfftakerRates orr ON orr.CategoryId = wc.CategoryId
          LEFT JOIN SalesRates sr ON sr.CategoryId = wc.CategoryId
        )
        SELECT
          FORMAT(ws.SubmittedAt, 'yyyy-MM') + ' (Actual)' AS periodLabel,
          COALESCE(wc.CategoryName, 'Uncategorized') AS categoryName,
          COUNT(ws.SubmissionId) AS submissionsCount,
          CAST(COALESCE(SUM(ws.ActualWeightKg), 0) AS FLOAT) AS actualWeightKg,
          CAST(COALESCE(SUM(ws.TokensEarned), 0) AS FLOAT) AS tokensEarned,
          CAST(COALESCE(SUM(ws.ActualWeightKg * COALESCE(cpr.RealizedPricePerKg, 0)), 0) AS FLOAT) AS offtakerValuePhp,
          CAST(0 AS BIT) AS isForecast,
          CAST(NULL AS FLOAT) AS confidenceLowKg,
          CAST(NULL AS FLOAT) AS confidenceHighKg
        FROM dbo.WasteSubmissions ws
        LEFT JOIN dbo.WasteCategories wc ON wc.CategoryId = ws.CategoryId
        LEFT JOIN CategoryPriceRate cpr ON cpr.CategoryId = ws.CategoryId
        WHERE (
            UPPER(TRIM(COALESCE(ws.AdminApprovalStatus, ''))) = 'APPROVED'
            OR UPPER(TRIM(COALESCE(ws.Status, ''))) IN ('APPROVED', 'VERIFIED_ACCEPTED')
          )
          AND FORMAT(ws.SubmittedAt, 'yyyy-MM') >= @StartPeriod
          AND FORMAT(ws.SubmittedAt, 'yyyy-MM') <= @EndPeriod
          AND (@Category = 'All Categories' OR wc.CategoryName = @Category)
        GROUP BY
          FORMAT(ws.SubmittedAt, 'yyyy-MM'),
          wc.CategoryName,
          cpr.RealizedPricePerKg
        ORDER BY periodLabel ASC, categoryName ASC;
      `);

    return NextResponse.json({
      success: true,
      source: 'live-db',
      categories,
      rows: (histResult.recordset ?? []) as ActualWasteReportRow[],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load actual report data';
    console.error('Error fetching actual admin reports:', err);
    return NextResponse.json(
      { success: false, source: 'live-db', categories: [], rows: [], error: message },
      { status: 500 }
    );
  }
}