import { NextRequest, NextResponse } from 'next/server';

//export const dynamic = 'force-dynamic';

export interface DemoReportRow {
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

const DEMO_ROWS: DemoReportRow[] = [
  { periodLabel: '2026-06 (Actual)', categoryName: 'PET & HDPE Plastics', submissionsCount: 142, actualWeightKg: 1180.5, tokensEarned: 17707.5, offtakerValuePhp: 23610, isForecast: false },
  { periodLabel: '2026-06 (Actual)', categoryName: 'Clean Paper & Cardboard', submissionsCount: 98, actualWeightKg: 940.0, tokensEarned: 7520.0, offtakerValuePhp: 9400, isForecast: false },
  { periodLabel: '2026-06 (Actual)', categoryName: 'Metals & Aluminum', submissionsCount: 64, actualWeightKg: 410.2, tokensEarned: 10255.0, offtakerValuePhp: 18459, isForecast: false },
  { periodLabel: '2026-07 (Actual)', categoryName: 'PET & HDPE Plastics', submissionsCount: 168, actualWeightKg: 1390.0, tokensEarned: 20850.0, offtakerValuePhp: 27800, isForecast: false },
  { periodLabel: '2026-07 (Actual)', categoryName: 'Clean Paper & Cardboard', submissionsCount: 112, actualWeightKg: 1065.4, tokensEarned: 8523.2, offtakerValuePhp: 10654, isForecast: false },
  { periodLabel: '2026-07 (Actual)', categoryName: 'Metals & Aluminum', submissionsCount: 71, actualWeightKg: 468.0, tokensEarned: 11700.0, offtakerValuePhp: 21060, isForecast: false },
  { periodLabel: '2026-08 (Actual)', categoryName: 'PET & HDPE Plastics', submissionsCount: 184, actualWeightKg: 1520.8, tokensEarned: 22812.0, offtakerValuePhp: 30416, isForecast: false },
  { periodLabel: '2026-08 (Actual)', categoryName: 'Clean Paper & Cardboard', submissionsCount: 125, actualWeightKg: 1190.0, tokensEarned: 9520.0, offtakerValuePhp: 11900, isForecast: false },
  { periodLabel: '2026-08 (Actual)', categoryName: 'Metals & Aluminum', submissionsCount: 83, actualWeightKg: 530.5, tokensEarned: 13262.5, offtakerValuePhp: 23872.5, isForecast: false },
  { periodLabel: '2026-09 (Actual)', categoryName: 'PET & HDPE Plastics', submissionsCount: 196, actualWeightKg: 1645.0, tokensEarned: 24675.0, offtakerValuePhp: 32900, isForecast: false },
  { periodLabel: '2026-09 (Actual)', categoryName: 'Clean Paper & Cardboard', submissionsCount: 134, actualWeightKg: 1280.2, tokensEarned: 10241.6, offtakerValuePhp: 12802, isForecast: false },
  { periodLabel: '2026-09 (Actual)', categoryName: 'Metals & Aluminum', submissionsCount: 89, actualWeightKg: 575.0, tokensEarned: 14375.0, offtakerValuePhp: 25875, isForecast: false },
  { periodLabel: '2026-10 (Actual)', categoryName: 'PET & HDPE Plastics', submissionsCount: 215, actualWeightKg: 1810.0, tokensEarned: 27150.0, offtakerValuePhp: 36200, isForecast: false },
  { periodLabel: '2026-10 (Actual)', categoryName: 'Clean Paper & Cardboard', submissionsCount: 148, actualWeightKg: 1410.5, tokensEarned: 11284.0, offtakerValuePhp: 14105, isForecast: false },
  { periodLabel: '2026-10 (Actual)', categoryName: 'Metals & Aluminum', submissionsCount: 95, actualWeightKg: 620.0, tokensEarned: 15500.0, offtakerValuePhp: 27900, isForecast: false },
  { periodLabel: '2026-11 (Actual)', categoryName: 'PET & HDPE Plastics', submissionsCount: 228, actualWeightKg: 1925.0, tokensEarned: 28875.0, offtakerValuePhp: 38500, isForecast: false },
  { periodLabel: '2026-11 (Actual)', categoryName: 'Clean Paper & Cardboard', submissionsCount: 156, actualWeightKg: 1495.0, tokensEarned: 11960.0, offtakerValuePhp: 14950, isForecast: false },
  { periodLabel: '2026-11 (Actual)', categoryName: 'Metals & Aluminum', submissionsCount: 102, actualWeightKg: 665.0, tokensEarned: 16625.0, offtakerValuePhp: 29925, isForecast: false },
];

function generateDemoForecasts(historical: DemoReportRow[], horizonMonths: number): DemoReportRow[] {
  const byCategory = new Map<string, DemoReportRow[]>();
  for (const row of historical) {
    const list = byCategory.get(row.categoryName) ?? [];
    list.push(row);
    byCategory.set(row.categoryName, list);
  }

  const forecasts: DemoReportRow[] = [];
  const baseDate = new Date(2026, 10, 1); // Nov 2026

  byCategory.forEach((rows, categoryName) => {
    const sorted = [...rows].sort((a, b) => a.periodLabel.localeCompare(b.periodLabel));
    const n = sorted.length;
    if (n === 0) return;

    const latest = sorted[n - 1];
    const avgWeight = sorted.reduce((sum, r) => sum + r.actualWeightKg, 0) / n;
    const slope =
      n > 1
        ? Math.max((latest.actualWeightKg - sorted[0].actualWeightKg) / (n - 1), avgWeight * 0.03)
        : avgWeight * 0.05;

    const tokenPerKg = latest.actualWeightKg > 0 ? latest.tokensEarned / latest.actualWeightKg : 15;
    const phpPerKg = latest.actualWeightKg > 0 ? latest.offtakerValuePhp / latest.actualWeightKg : 20;

    for (let step = 1; step <= horizonMonths; step++) {
      const nextMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + step, 1);
      const label = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')} (Forecast)`;

      const projectedWeight = Number(Math.max(0, latest.actualWeightKg + slope * step).toFixed(2));
      const projectedSubmissions = Math.max(1, Math.round(latest.submissionsCount * Math.pow(1.05, step)));
      const projectedTokens = Number((projectedWeight * tokenPerKg).toFixed(2));
      const projectedValue = Number((projectedWeight * phpPerKg).toFixed(2));
      const margin = projectedWeight * (0.06 + step * 0.02);

      forecasts.push({
        periodLabel: label,
        categoryName,
        submissionsCount: projectedSubmissions,
        actualWeightKg: projectedWeight,
        tokensEarned: projectedTokens,
        offtakerValuePhp: projectedValue,
        isForecast: true,
        confidenceLowKg: Number(Math.max(0, projectedWeight - margin).toFixed(2)),
        confidenceHighKg: Number((projectedWeight + margin).toFixed(2)),
      });
    }
  });

  return forecasts;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get('mode') === 'forecast' ? 'forecast' : 'historical';
    const category = searchParams.get('category') ?? 'All Categories';
    const startPeriod = searchParams.get('startPeriod') ?? '2026-06';
    const endPeriod = searchParams.get('endPeriod') ?? '2026-11';
    const horizonMonths = Math.min(Math.max(Number(searchParams.get('horizonMonths') ?? 3), 1), 24);

    const filteredHistorical = DEMO_ROWS.filter((row) => {
      const ym = row.periodLabel.slice(0, 7);
      const matchesCategory = category === 'All Categories' || row.categoryName === category;
      const matchesStart = !startPeriod || ym >= startPeriod;
      const matchesEnd = !endPeriod || ym <= endPeriod;
      return matchesCategory && matchesStart && matchesEnd;
    });

    if (mode === 'historical') {
      return NextResponse.json({
        success: true,
        source: 'demo-api',
        rows: filteredHistorical,
      });
    }

    const categoryHistoricalForForecast = DEMO_ROWS.filter(
      (row) => category === 'All Categories' || row.categoryName === category
    );
    const forecasts = generateDemoForecasts(categoryHistoricalForForecast, horizonMonths);

    return NextResponse.json({
      success: true,
      source: 'demo-api',
      rows: [...filteredHistorical, ...forecasts],
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to generate demo report rows' },
      { status: 500 }
    );
  }
}