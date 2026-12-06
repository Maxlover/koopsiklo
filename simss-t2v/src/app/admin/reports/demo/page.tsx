'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  BarChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  FileSpreadsheet,
  FileText,
  TrendingUp,
  Scale,
  Coins,
  Truck,
  Filter,
  Calendar,
  Layers,
  BookmarkCheck,
  RotateCcw,
  ArrowLeft,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ReportMode = 'historical' | 'forecast';

export interface WasteReportRow {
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

const DEMO_STORAGE_KEY = 't2v_admin_reports_demo_snapshot_v1';

const CATEGORIES = [
  'All Categories',
  'PET & HDPE Plastics',
  'Clean Paper & Cardboard',
  'Metals & Aluminum',
  'Glass & Cullet',
  'Residual / Recyclable Mix',
];

const PIE_COLORS = ['#0d9488', '#0284c7', '#d97706', '#4f46e5', '#10b981', '#e11d48'];

export const INITIAL_DEMO_DATA: WasteReportRow[] = [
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

function buildForecastRows(historical: WasteReportRow[], horizonMonths: number): WasteReportRow[] {
  const byCategory = new Map<string, WasteReportRow[]>();
  for (const row of historical) {
    if (row.isForecast) continue;
    const list = byCategory.get(row.categoryName) ?? [];
    list.push(row);
    byCategory.set(row.categoryName, list);
  }

  const forecasts: WasteReportRow[] = [];
  const baseDate = new Date(2026, 10, 1);

  byCategory.forEach((rows, categoryName) => {
    const sorted = [...rows].sort((a, b) => a.periodLabel.localeCompare(b.periodLabel));
    const n = sorted.length;
    if (n === 0) return;

    const latest = sorted[n - 1];
    const avgWeight = sorted.reduce((acc, r) => acc + r.actualWeightKg, 0) / n;
    const firstWeight = sorted[0].actualWeightKg;
    const monthlySlopeKg = n > 1 ? (latest.actualWeightKg - firstWeight) / (n - 1) : avgWeight * 0.06;
    const positiveSlope = Math.max(monthlySlopeKg, avgWeight * 0.03);

    const tokenRatio = latest.actualWeightKg > 0 ? latest.tokensEarned / latest.actualWeightKg : 15;
    const valueRatio = latest.actualWeightKg > 0 ? latest.offtakerValuePhp / latest.actualWeightKg : 20;

    for (let step = 1; step <= horizonMonths; step++) {
      const futureDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + step, 1);
      const ym = `${futureDate.getFullYear()}-${String(futureDate.getMonth() + 1).padStart(2, '0')} (Forecast)`;

      const projectedWeight = Number(
        Math.max(0, latest.actualWeightKg + positiveSlope * step).toFixed(2)
      );
      const projectedSubs = Math.max(1, Math.round(latest.submissionsCount * Math.pow(1.05, step)));
      const projectedTokens = Number((projectedWeight * tokenRatio).toFixed(2));
      const projectedValue = Number((projectedWeight * valueRatio).toFixed(2));
      const margin = projectedWeight * (0.06 + step * 0.02);

      forecasts.push({
        periodLabel: ym,
        categoryName,
        submissionsCount: projectedSubs,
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

export default function DemoReportsPage() {
  const [mode, setMode] = useState<ReportMode>('forecast');
  const [selectedCategory, setSelectedCategory] = useState<string>('All Categories');
  const [horizonMonths, setHorizonMonths] = useState<number>(3);
  const [startPeriod, setStartPeriod] = useState<string>('2026-06');
  const [endPeriod, setEndPeriod] = useState<string>('2026-11');
  const [demoRows, setDemoRows] = useState<WasteReportRow[]>(INITIAL_DEMO_DATA);
  const [notice, setNotice] = useState<string | null>(
    'Demo Sandbox Active — Using saved demo dataset for presentation.'
  );

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(DEMO_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setDemoRows(parsed);
          setNotice('Loaded your saved Demo Snapshot from browser storage.');
        }
      }
    } catch {
      // keep INITIAL_DEMO_DATA
    }
  }, []);

  const combinedRows = useMemo(() => {
    const historicalOnly = demoRows.filter((r) => !r.isForecast);
    const backendForecasts = demoRows.filter((r) => r.isForecast);

    const filteredHistorical = historicalOnly.filter((r) => {
      const ym = r.periodLabel.slice(0, 7);
      const afterStart = !startPeriod || ym >= startPeriod;
      const beforeEnd = !endPeriod || ym <= endPeriod;
      const catMatch = selectedCategory === 'All Categories' || r.categoryName === selectedCategory;
      return afterStart && beforeEnd && catMatch;
    });

    const generatedForecasts =
      backendForecasts.length > 0
        ? backendForecasts.filter(
            (r) => selectedCategory === 'All Categories' || r.categoryName === selectedCategory
          )
        : buildForecastRows(
            historicalOnly.filter(
              (r) => selectedCategory === 'All Categories' || r.categoryName === selectedCategory
            ),
            horizonMonths
          );

    if (mode === 'historical') {
      return filteredHistorical;
    }
    return [...filteredHistorical, ...generatedForecasts];
  }, [demoRows, mode, selectedCategory, startPeriod, endPeriod, horizonMonths]);

  const handleSaveSnapshot = () => {
    const snapshot = combinedRows.length > 0 ? combinedRows : INITIAL_DEMO_DATA;
    setDemoRows(snapshot);
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore storage errors
    }
    setNotice(`Saved ${snapshot.length} demo rows to your browser snapshot.`);
  };

  const handleResetDemo = () => {
    setDemoRows(INITIAL_DEMO_DATA);
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(INITIAL_DEMO_DATA));
    } catch {
      // ignore storage errors
    }
    setNotice('Reset demo data to default Barangay Bukal sample values.');
  };

  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { categoryName: string; totalWeightKg: number; submissionsCount: number; tokensEarned: number; offtakerValuePhp: number }
    >();

    for (const row of combinedRows) {
      const curr = map.get(row.categoryName) ?? {
        categoryName: row.categoryName,
        totalWeightKg: 0,
        submissionsCount: 0,
        tokensEarned: 0,
        offtakerValuePhp: 0,
      };
      curr.totalWeightKg = Number((curr.totalWeightKg + row.actualWeightKg).toFixed(2));
      curr.submissionsCount += row.submissionsCount;
      curr.tokensEarned = Number((curr.tokensEarned + row.tokensEarned).toFixed(2));
      curr.offtakerValuePhp = Number((curr.offtakerValuePhp + row.offtakerValuePhp).toFixed(2));
      map.set(row.categoryName, curr);
    }

    const items = Array.from(map.values()).sort((a, b) => b.totalWeightKg - a.totalWeightKg);
    const totalW = items.reduce((s, i) => s + i.totalWeightKg, 0);

    return items.map((item) => ({
      ...item,
      sharePct: totalW > 0 ? Number(((item.totalWeightKg / totalW) * 100).toFixed(1)) : 0,
    }));
  }, [combinedRows]);

  const chartSeries = useMemo(() => {
    const map = new Map<
      string,
      {
        period: string;
        historicalWeightKg: number;
        forecastWeightKg: number;
        confidenceLowKg: number | null;
        confidenceHighKg: number | null;
        tokensEarned: number;
        offtakerValuePhp: number;
      }
    >();

    for (const row of combinedRows) {
      const existing = map.get(row.periodLabel) ?? {
        period: row.periodLabel,
        historicalWeightKg: 0,
        forecastWeightKg: 0,
        confidenceLowKg: null,
        confidenceHighKg: null,
        tokensEarned: 0,
        offtakerValuePhp: 0,
      };

      if (row.isForecast) {
        existing.forecastWeightKg = Number((existing.forecastWeightKg + row.actualWeightKg).toFixed(2));
        existing.confidenceLowKg = Number(
          ((existing.confidenceLowKg ?? 0) + (row.confidenceLowKg ?? row.actualWeightKg * 0.9)).toFixed(2)
        );
        existing.confidenceHighKg = Number(
          ((existing.confidenceHighKg ?? 0) + (row.confidenceHighKg ?? row.actualWeightKg * 1.1)).toFixed(2)
        );
      } else {
        existing.historicalWeightKg = Number((existing.historicalWeightKg + row.actualWeightKg).toFixed(2));
      }

      existing.tokensEarned = Number((existing.tokensEarned + row.tokensEarned).toFixed(2));
      existing.offtakerValuePhp = Number((existing.offtakerValuePhp + row.offtakerValuePhp).toFixed(2));
      map.set(row.periodLabel, existing);
    }

    return Array.from(map.values());
  }, [combinedRows]);

  const metrics = useMemo(() => {
    const activeSlice = mode === 'forecast' ? combinedRows.filter((r) => r.isForecast) : combinedRows;
    const sourceRows = activeSlice.length > 0 ? activeSlice : combinedRows;

    const totalSubmissions = sourceRows.reduce((s, r) => s + r.submissionsCount, 0);
    const totalWeightKg = Number(sourceRows.reduce((s, r) => s + r.actualWeightKg, 0).toFixed(2));
    const totalTokensEarned = Number(sourceRows.reduce((s, r) => s + r.tokensEarned, 0).toFixed(2));
    const totalOfftakerValuePhp = Number(sourceRows.reduce((s, r) => s + r.offtakerValuePhp, 0).toFixed(2));

    let growthRatePct = 0;
    if (chartSeries.length >= 2) {
      const first = chartSeries[0];
      const last = chartSeries[chartSeries.length - 1];
      const firstVal = first.historicalWeightKg || first.forecastWeightKg;
      const lastVal = last.forecastWeightKg || last.historicalWeightKg;
      if (firstVal > 0) {
        growthRatePct = Number((((lastVal - firstVal) / firstVal) * 100).toFixed(1));
      }
    }

    return { totalSubmissions, totalWeightKg, totalTokensEarned, totalOfftakerValuePhp, growthRatePct };
  }, [combinedRows, chartSeries, mode]);

  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        combinedRows.map((r) => ({
          Period: r.periodLabel,
          Type: r.isForecast ? 'Forecast' : 'Actual (Verified)',
          Category: r.categoryName,
          Submissions: r.submissionsCount,
          'Weight (kg)': r.actualWeightKg,
          'K-S pts Credited': r.tokensEarned,
          'Off-Taker Value (PHP)': r.offtakerValuePhp,
          'Forecast Low (kg)': r.confidenceLowKg ?? '',
          'Forecast High (kg)': r.confidenceHighKg ?? '',
        }))
      ),
      'Demo Waste & Forecast'
    );
    XLSX.writeFile(wb, `K-S_DEMO_${mode}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(16);
    doc.text('Koop-Siklo (K-S) — Demo Reports & Forecasting Sandbox', 40, 42);
    autoTable(doc, {
      startY: 64,
      head: [['Period', 'Mode', 'Category', 'Submissions', 'Weight (kg)', 'K-S pts', 'Off-Taker (PHP)']],
      body: combinedRows.map((r) => [
        r.periodLabel,
        r.isForecast ? 'Forecast' : 'Actual',
        r.categoryName,
        r.submissionsCount.toLocaleString(),
        r.actualWeightKg.toFixed(2),
        r.tokensEarned.toFixed(2),
        r.offtakerValuePhp.toFixed(2),
      ]),
      headStyles: { fillColor: [13, 148, 136] },
    });
    doc.save(`K-S_DEMO_${mode}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8 text-slate-900">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white p-6 rounded-2xl border border-amber-200 shadow-sm">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                <TrendingUp className="w-3.5 h-3.5" />
                Demo Sandbox Route (/demo)
              </span>
              <Link
                href="/admin/reports"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
              >
                <ArrowLeft className="w-3 h-3" />
                Back to Live Reports
              </Link>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Koop-Siklo (K-S) Demo — Waste &amp; Forecast Analytics
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Isolated demo route with non-cash K-S pts and MRF off-taker projections.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleSaveSnapshot}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-300 hover:bg-amber-100 transition"
            >
              <BookmarkCheck className="w-4 h-4" />
              Save Demo Snapshot
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 transition"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Demo
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 transition"
            >
              <FileText className="w-4 h-4" />
              PDF (.pdf)
            </button>
          </div>
        </div>

        {notice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">
            {notice}
          </div>
        )}

        {/* Controls */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 w-fit">
              <button
                type="button"
                onClick={() => setMode('historical')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'historical' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Historical Report
              </button>
              <button
                type="button"
                onClick={() => setMode('forecast')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'forecast' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600'
                }`}
              >
                Forecast Data Analysis
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Filter className="w-3.5 h-3.5" />
              <span>Demo filters</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Waste Category</label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Start Month</label>
              <input
                type="month"
                value={startPeriod}
                onChange={(e) => setStartPeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">End Month</label>
              <input
                type="month"
                value={endPeriod}
                onChange={(e) => setEndPeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Forecast Horizon</label>
              <select
                value={horizonMonths}
                onChange={(e) => setHorizonMonths(Number(e.target.value))}
                disabled={mode !== 'forecast'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
              >
                <option value={3}>Next 3 Months</option>
                <option value={6}>Next 6 Months</option>
                <option value={12}>Next 12 Months</option>
              </select>
            </div>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>{mode === 'forecast' ? 'Projected Weight' : 'Verified Weight'}</span>
              <Scale className="w-4 h-4 text-teal-600" />
            </div>
            <div className="mt-2 text-2xl font-bold">{metrics.totalWeightKg.toLocaleString()} kg</div>
            <p className="mt-1 text-xs text-slate-500">{metrics.totalSubmissions.toLocaleString()} submissions</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>Non-Cash Points</span>
              <Coins className="w-4 h-4 text-amber-600" />
            </div>
            <div className="mt-2 text-2xl font-bold">{metrics.totalTokensEarned.toLocaleString()} K-S pts</div>
            <p className="mt-1 text-xs text-slate-500">Redeemable for goods, refill &amp; utility offsets</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>Off-Taker Valuation</span>
              <Truck className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="mt-2 text-2xl font-bold">₱{metrics.totalOfftakerValuePhp.toLocaleString()}</div>
            <p className="mt-1 text-xs text-slate-500">Bulk batch revenue estimate</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
              <span>Trend Delta</span>
              <Calendar className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="mt-2 text-2xl font-bold">
              {metrics.growthRatePct >= 0 ? `+${metrics.growthRatePct}%` : `${metrics.growthRatePct}%`}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {chartSeries[0]?.period ?? 'N/A'} → {chartSeries[chartSeries.length - 1]?.period ?? 'N/A'}
            </p>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-bold mb-3">Waste Volume &amp; Forecast Trajectory (kg)</h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="historicalWeightKg" name="Verified Weight (kg)" fill="#0d9488" radius={[6, 6, 0, 0]} />
                  {mode === 'forecast' ? (
                    <Line yAxisId="left" type="monotone" dataKey="forecastWeightKg" name="Forecast Weight (kg)" stroke="#d97706" strokeWidth={2.5} strokeDasharray="5 5" />
                  ) : (
                    <Line yAxisId="right" type="monotone" dataKey="tokensEarned" name="K-S pts Allocated" stroke="#4f46e5" strokeWidth={2.5} />
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-bold mb-3">Off-Taker Value Potential (PHP)</h2>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="offtakerValuePhp" name="Off-Taker Value (PHP)" stroke="#0284c7" fill="#bae6fd" fillOpacity={0.55} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-3">
              <Layers className="w-4 h-4 text-teal-600" />
              <h2 className="text-base font-bold">Category Weight Breakdown (kg)</h2>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryBreakdown} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="categoryName" width={145} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="totalWeightKg" name="Total Weight (kg)" fill="#0d9488" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-base font-bold mb-3">Category Share</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 h-72">
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categoryBreakdown} dataKey="totalWeightKg" nameKey="categoryName" cx="50%" cy="50%" innerRadius={48} outerRadius={82}>
                      {categoryBreakdown.map((entry, i) => (
                        <Cell key={entry.categoryName} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5 overflow-y-auto max-h-64">
                {categoryBreakdown.map((item, idx) => (
                  <div key={item.categoryName} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                      <span className="font-medium truncate">{item.categoryName}</span>
                    </div>
                    <span className="font-semibold ml-2">{item.sharePct}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold">Demo Breakdown Ledger ({combinedRows.length} rows)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Submissions</th>
                  <th className="py-3 px-4 text-right">Weight (kg)</th>
                  <th className="py-3 px-4 text-right">K-S pts</th>
                  <th className="py-3 px-4 text-right">Off-Taker (PHP)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {combinedRows.map((row, i) => (
                  <tr key={`${row.periodLabel}-${row.categoryName}-${i}`} className={row.isForecast ? 'bg-amber-50/40' : ''}>
                    <td className="py-3 px-4 font-medium">{row.periodLabel}</td>
                    <td className="py-3 px-4">{row.isForecast ? 'Forecast' : 'Verified'}</td>
                    <td className="py-3 px-4">{row.categoryName}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{row.submissionsCount.toLocaleString()}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">{row.actualWeightKg.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">{row.tokensEarned.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right tabular-nums">₱{row.offtakerValuePhp.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}