'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  RefreshCw,
  Calendar,
  Layers,
  Database,
  BookmarkCheck,
  ExternalLink,
  ShieldCheck,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ReportMode = 'historical' | 'forecast' | 'approval-audit';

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

interface AuditSummary {
  totalSubmissions: number;
  approvedCount: number;
  rejectedCount: number;
  pendingGateBCount: number;
  totalWeightKg: number;
  totalTokensEarned: number;
  avgTurnaroundHours: number;
}

interface RejectionAuditRow {
  categoryName: string;
  submissionStatus: string;
  adminApprovalStatus: string;
  rejectionReason: string;
  rejectedCount: number;
  rejectedWeightKg: number;
}

interface ReviewerAuditRow {
  inspectorName: string;
  adminApproverName: string;
  totalSubmissions: number;
  approvedCount: number;
  rejectedCount: number;
  pendingGateBCount: number;
  rejectionRatePct: number;
  avgTurnaroundHours: number;
}

interface PendingQueueRow {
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

interface SummaryMetrics {
  totalSubmissions: number;
  totalWeightKg: number;
  totalTokensEarned: number;
  totalOfftakerValuePhp: number;
  growthRatePct: number;
}

interface CategoryBreakdownItem {
  categoryName: string;
  totalWeightKg: number;
  submissionsCount: number;
  tokensEarned: number;
  offtakerValuePhp: number;
  sharePct: number;
}

const DEMO_STORAGE_KEY = 't2v_admin_reports_demo_snapshot_v1';
const PIE_COLORS = ['#0d9488', '#0284c7', '#d97706', '#4f46e5', '#10b981', '#e11d48'];

export default function AdminActualReportsPage() {
  const [mode, setMode] = useState<ReportMode>('historical');
  const [selectedCategory, setSelectedCategory] = useState<string>('All Categories');
  const [dbCategories, setDbCategories] = useState<string[]>([]);
  const [horizonMonths, setHorizonMonths] = useState<number>(3);
  const [startPeriod, setStartPeriod] = useState<string>('2026-01');
  const [endPeriod, setEndPeriod] = useState<string>('2026-12');

  const [rows, setRows] = useState<WasteReportRow[]>([]);
  const [auditSummary, setAuditSummary] = useState<AuditSummary | null>(null);
  const [rejections, setRejections] = useState<RejectionAuditRow[]>([]);
  const [reviewerAudit, setReviewerAudit] = useState<ReviewerAuditRow[]>([]);
  const [pendingQueue, setPendingQueue] = useState<PendingQueueRow[]>([]);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const fetchActualReports = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        mode,
        category: selectedCategory,
        horizonMonths: String(horizonMonths),
        startPeriod,
        endPeriod,
      });
      const res = await fetch(`/api/admin/reports?${params.toString()}`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.success) {
        setRows([]);
        setAuditSummary(null);
        setRejections([]);
        setReviewerAudit([]);
        setPendingQueue([]);
        setErrorMsg(json?.error || 'Failed to retrieve actual report data from SQL Server.');
        return;
      }

      if (Array.isArray(json.categories)) {
        setDbCategories(json.categories);
      }
      setRows(Array.isArray(json.rows) ? json.rows : []);
      setAuditSummary(json.auditSummary ?? null);
      setRejections(Array.isArray(json.rejections) ? json.rejections : []);
      setReviewerAudit(Array.isArray(json.reviewerAudit) ? json.reviewerAudit : []);
      setPendingQueue(Array.isArray(json.pendingQueue) ? json.pendingQueue : []);
    } catch (err: unknown) {
      setRows([]);
      setErrorMsg(
        err instanceof Error ? err.message : 'Network error while querying /api/admin/reports.'
      );
    } finally {
      setLoading(false);
    }
  }, [mode, selectedCategory, horizonMonths, startPeriod, endPeriod]);

  useEffect(() => {
    fetchActualReports();
  }, [fetchActualReports]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(['All Categories', ...dbCategories]);
    if (mode === 'approval-audit') {
      set.add('Pre-Listing / Compliance Rejected');
    }
    for (const r of rows) {
      if (r.categoryName) set.add(r.categoryName);
    }
    return Array.from(set);
  }, [dbCategories, rows, mode]);

  const handleSaveSnapshotToDemo = () => {
    if (rows.length === 0) {
      setSavedNotice('No actual rows available to save into the demo snapshot.');
      return;
    }
    try {
      window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(rows));
      setSavedNotice(`Saved ${rows.length} actual rows to Demo Snapshot. Open /admin/reports/demo to view.`);
    } catch {
      setSavedNotice('Unable to write demo snapshot to browser storage.');
    }
  };

  const categoryBreakdown: CategoryBreakdownItem[] = useMemo(() => {
    const map = new Map<
      string,
      {
        categoryName: string;
        totalWeightKg: number;
        submissionsCount: number;
        tokensEarned: number;
        offtakerValuePhp: number;
      }
    >();

    for (const row of rows) {
      const catKey = row.categoryName || 'Uncategorized';
      const curr = map.get(catKey) ?? {
        categoryName: catKey,
        totalWeightKg: 0,
        submissionsCount: 0,
        tokensEarned: 0,
        offtakerValuePhp: 0,
      };
      curr.totalWeightKg = Number((curr.totalWeightKg + Number(row.actualWeightKg || 0)).toFixed(2));
      curr.submissionsCount += Number(row.submissionsCount || 0);
      curr.tokensEarned = Number((curr.tokensEarned + Number(row.tokensEarned || 0)).toFixed(2));
      curr.offtakerValuePhp = Number((curr.offtakerValuePhp + Number(row.offtakerValuePhp || 0)).toFixed(2));
      map.set(catKey, curr);
    }

    const items = Array.from(map.values()).sort((a, b) => b.totalWeightKg - a.totalWeightKg);
    const totalW = items.reduce((s, item) => s + item.totalWeightKg, 0);

    return items.map((item) => ({
      ...item,
      sharePct: totalW > 0 ? Number(((item.totalWeightKg / totalW) * 100).toFixed(1)) : 0,
    }));
  }, [rows]);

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

    for (const row of rows) {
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
        existing.forecastWeightKg = Number(
          (existing.forecastWeightKg + Number(row.actualWeightKg || 0)).toFixed(2)
        );
        if (row.confidenceLowKg !== undefined && row.confidenceLowKg !== null) {
          existing.confidenceLowKg = Number(
            ((existing.confidenceLowKg ?? 0) + Number(row.confidenceLowKg)).toFixed(2)
          );
        }
        if (row.confidenceHighKg !== undefined && row.confidenceHighKg !== null) {
          existing.confidenceHighKg = Number(
            ((existing.confidenceHighKg ?? 0) + Number(row.confidenceHighKg)).toFixed(2)
          );
        }
      } else {
        existing.historicalWeightKg = Number(
          (existing.historicalWeightKg + Number(row.actualWeightKg || 0)).toFixed(2)
        );
      }

      existing.tokensEarned = Number((existing.tokensEarned + Number(row.tokensEarned || 0)).toFixed(2));
      existing.offtakerValuePhp = Number(
        (existing.offtakerValuePhp + Number(row.offtakerValuePhp || 0)).toFixed(2)
      );
      map.set(row.periodLabel, existing);
    }

    return Array.from(map.values());
  }, [rows]);

  const metrics: SummaryMetrics = useMemo(() => {
    const activeSlice =
      mode === 'forecast' && rows.some((r) => r.isForecast)
        ? rows.filter((r) => r.isForecast)
        : rows;

    const totalSubmissions = activeSlice.reduce((s, r) => s + Number(r.submissionsCount || 0), 0);
    const totalWeightKg = Number(
      activeSlice.reduce((s, r) => s + Number(r.actualWeightKg || 0), 0).toFixed(2)
    );
    const totalTokensEarned = Number(
      activeSlice.reduce((s, r) => s + Number(r.tokensEarned || 0), 0).toFixed(2)
    );
    const totalOfftakerValuePhp = Number(
      activeSlice.reduce((s, r) => s + Number(r.offtakerValuePhp || 0), 0).toFixed(2)
    );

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

    return {
      totalSubmissions,
      totalWeightKg,
      totalTokensEarned,
      totalOfftakerValuePhp,
      growthRatePct,
    };
  }, [rows, chartSeries, mode]);

  const pageTitle =
    mode === 'forecast'
      ? 'Actual Waste Diversion & Forecast Analysis'
      : mode === 'approval-audit'
      ? 'Gate A / Gate B Approval & Rejection Audit Report'
      : 'Actual MRF Waste Submissions & T2V pts Report';

  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new();

    const summarySheet = [
      { Metric: 'Data Source', Value: 'Live SQL Server (db_9b4298_trash2value)' },
      { Metric: 'Report Mode', Value: mode },
      { Metric: 'Category Filter', Value: selectedCategory },
      { Metric: 'Period Window', Value: `${startPeriod} to ${endPeriod}` },
      { Metric: 'Total Submissions', Value: metrics.totalSubmissions },
      { Metric: 'Total Weight (kg)', Value: metrics.totalWeightKg },
      { Metric: 'Total K-S pts Credited', Value: metrics.totalTokensEarned },
      { Metric: 'Total Off-Taker Value (PHP)', Value: metrics.totalOfftakerValuePhp },
      { Metric: 'Period Trend (%)', Value: `${metrics.growthRatePct}%` },
    ];

    const categorySheet = categoryBreakdown.map((c) => ({
      Category: c.categoryName,
      'Share (%)': c.sharePct,
      'Weight (kg)': c.totalWeightKg,
      Submissions: c.submissionsCount,
      'K-S pts': c.tokensEarned,
      'Off-Taker Value (PHP)': c.offtakerValuePhp,
    }));

    const ledgerSheet = rows.map((r) => ({
      Period: r.periodLabel,
      Status: r.isForecast ? 'Forecast' : 'Verified / Audited',
      Category: r.categoryName,
      Submissions: r.submissionsCount,
      'Weight (kg)': r.actualWeightKg,
      'K-S pts': r.tokensEarned,
      'Off-Taker Value (PHP)': r.offtakerValuePhp,
      'Forecast Low (kg)': r.confidenceLowKg ?? '',
      'Forecast High (kg)': r.confidenceHighKg ?? '',
    }));

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summarySheet), 'Executive Summary');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(categorySheet), 'Category Breakdown');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ledgerSheet), 'Actual Ledger');

    if (mode === 'approval-audit') {
      const rejectionSheet = rejections.map((item) => ({
        Category: item.categoryName,
        'Gate A Status': item.submissionStatus,
        'Gate B Status': item.adminApprovalStatus,
        Reason: item.rejectionReason,
        'Rejected Count': item.rejectedCount,
        'Rejected Weight (kg)': item.rejectedWeightKg,
      }));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rejectionSheet), 'Rejections & Reasons');
    }

    XLSX.writeFile(
      wb,
      `K-S_${mode}_${selectedCategory.replace(/[^a-zA-Z0-9]/g, '_')}_${new Date()
        .toISOString()
        .slice(0, 10)}.xlsx`
    );
  };

  const handleDownloadPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text(`Koop-Siklo (K-S) — ${pageTitle}`, 40, 42);

    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Source: Live SQL Server   |   Category: ${selectedCategory}   |   Window: ${startPeriod} to ${endPeriod}   |   Generated: ${new Date().toLocaleString()}`,
      40,
      60
    );

    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Submissions: ${metrics.totalSubmissions.toLocaleString()}   |   Weight: ${metrics.totalWeightKg.toLocaleString()} kg   |   K-S pts: ${metrics.totalTokensEarned.toLocaleString()}   |   Off-Taker Est.: PHP ${metrics.totalOfftakerValuePhp.toLocaleString()}`,
      40,
      80
    );

    autoTable(doc, {
      startY: 96,
      head: [['Period', 'Status', 'Category', 'Submissions', 'Weight (kg)', 'K-S pts', 'Off-Taker (PHP)']],
      body: rows.map((r) => [
        r.periodLabel,
        r.isForecast ? 'Forecast' : 'Actual',
        r.categoryName,
        r.submissionsCount.toLocaleString(),
        Number(r.actualWeightKg || 0).toFixed(2),
        Number(r.tokensEarned || 0).toFixed(2),
        Number(r.offtakerValuePhp || 0).toFixed(2),
      ]),
      styles: { fontSize: 8.5, cellPadding: 5 },
      headStyles: { fillColor: [13, 148, 136] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    doc.save(`K-S_${mode}_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  return (
    <div className="min-h-screen bg-slate-50 p-6 md:p-8 text-slate-900">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header & Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200">
                <Database className="w-3.5 h-3.5" />
                Live Actual Database (db_9b4298_trash2value)
              </span>
              <Link
                href="/admin/reports/demo"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100 transition"
              >
                Open Demo Sandbox
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{pageTitle}</h1>
            <p className="text-sm text-slate-600 mt-1">
              Sourced from <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">dbo.WasteSubmissions</code>,{' '}
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">dbo.WasteCategories</code>,{' '}
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">dbo.MRFInventoryBatches</code>,{' '}
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">dbo.OfftakerDispatches</code>, and{' '}
              <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">dbo.SalesDispatches</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={fetchActualReports}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh Live
            </button>

            <button
              type="button"
              onClick={handleSaveSnapshotToDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 transition"
            >
              <BookmarkCheck className="w-4 h-4" />
              Save to Demo
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel (.xlsx)
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 transition shadow-sm disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              PDF (.pdf)
            </button>
          </div>
        </div>

        {/* Mode & Filters */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 w-fit">
              <button
                type="button"
                onClick={() => setMode('historical')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'historical'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Actual Report
              </button>
              <button
                type="button"
                onClick={() => setMode('forecast')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'forecast'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Forecast Data Analysis
              </button>
              <button
                type="button"
                onClick={() => setMode('approval-audit')}
                className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                  mode === 'approval-audit'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Gate A / Gate B Audit
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Filter className="w-3.5 h-3.5" />
              <span>
                {mode === 'approval-audit'
                  ? 'Audit Gate A inspection, Gate B sign-off, rejections & pending queue'
                  : 'Filter actual approved submissions'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Waste Category
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Start Month
              </label>
              <input
                type="month"
                value={startPeriod}
                onChange={(e) => setStartPeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                End Month
              </label>
              <input
                type="month"
                value={endPeriod}
                onChange={(e) => setEndPeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Forecast Horizon (Months)
              </label>
              <select
                value={horizonMonths}
                onChange={(e) => setHorizonMonths(Number(e.target.value))}
                disabled={mode !== 'forecast'}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                <option value={3}>Next 3 Months</option>
                <option value={6}>Next 6 Months</option>
                <option value={12}>Next 12 Months</option>
              </select>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            {errorMsg}
          </div>
        )}

        {savedNotice && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-sm flex items-center justify-between gap-2">
            <span>{savedNotice}</span>
            <Link href="/admin/reports/demo" className="text-xs font-semibold underline">
              Go to /admin/reports/demo
            </Link>
          </div>
        )}

        {/* KPI Summary Cards */}
        {mode === 'approval-audit' && auditSummary ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Approved Submissions</span>
                <ShieldCheck className="w-4 h-4 text-teal-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {Number(auditSummary.approvedCount || 0).toLocaleString()}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Of {Number(auditSummary.totalSubmissions || 0).toLocaleString()} total submissions
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Rejected Submissions</span>
                <AlertTriangle className="w-4 h-4 text-rose-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {Number(auditSummary.rejectedCount || 0).toLocaleString()}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Gate A &amp; Gate B rejection / contamination flags
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Gate B Pending Queue</span>
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {Number(auditSummary.pendingGateBCount || 0).toLocaleString()}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Awaiting administrator sign-off
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Avg Gate B Turnaround</span>
                <Calendar className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {Number(auditSummary.avgTurnaroundHours || 0).toFixed(1)}{' '}
                <span className="text-sm font-medium text-slate-500">hrs</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                SubmittedAt → AdminApprovedAt
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>{mode === 'forecast' ? 'Projected Weight' : 'Verified Weight'}</span>
                <Scale className="w-4 h-4 text-teal-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.totalWeightKg.toLocaleString()}{' '}
                <span className="text-sm font-medium text-slate-500">kg</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Across {metrics.totalSubmissions.toLocaleString()} submissions
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Non-Cash Points</span>
                <Coins className="w-4 h-4 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.totalTokensEarned.toLocaleString()}{' '}
                <span className="text-sm font-medium text-slate-500">K-S pts</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Redeemable for goods, refill &amp; utility offsets
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Off-Taker Valuation</span>
                <Truck className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                ₱{metrics.totalOfftakerValuePhp.toLocaleString()}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Realized dispatch &amp; sales valuation
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider">
                <span>Period Trend</span>
                <Calendar className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900">
                {metrics.growthRatePct >= 0 ? `+${metrics.growthRatePct}%` : `${metrics.growthRatePct}%`}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {chartSeries[0]?.period ?? 'N/A'} → {chartSeries[chartSeries.length - 1]?.period ?? 'N/A'}
              </p>
            </div>
          </div>
        )}

        {/* Empty State or Visualizations */}
        {loading ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            Loading actual records from SQL Server...
          </div>
        ) : rows.length === 0 ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-3">
            <TrendingUp className="w-8 h-8 text-slate-400 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">No Actual Records Found</h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              No rows in <code className="text-xs">dbo.WasteSubmissions</code> matched{' '}
              <span className="font-medium">{selectedCategory}</span> between{' '}
              <span className="font-medium">{startPeriod}</span> and{' '}
              <span className="font-medium">{endPeriod}</span>.
            </p>
          </div>
        ) : (
          <>
            {/* Trend Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                <h2 className="text-base font-bold text-slate-900 mb-1">
                  {mode === 'forecast'
                    ? 'Actual vs. Forecasted Waste Volume (kg)'
                    : mode === 'approval-audit'
                    ? 'Gate B Status Weight & K-S pts Distribution'
                    : 'Actual Waste Volume & K-S pts'}
                </h2>
                <p className="text-xs text-slate-500 mb-4">
                  Monthly weight alongside K-S pts or forecast trajectory.
                </p>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar
                        yAxisId="left"
                        dataKey="historicalWeightKg"
                        name="Weight (kg)"
                        fill="#0d9488"
                        radius={[6, 6, 0, 0]}
                      />
                      {mode === 'forecast' ? (
                        <Line
                          yAxisId="left"
                          type="monotone"
                          dataKey="forecastWeightKg"
                          name="Forecast Weight (kg)"
                          stroke="#d97706"
                          strokeWidth={2.5}
                          strokeDasharray="5 5"
                          dot={{ r: 4 }}
                        />
                      ) : (
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="tokensEarned"
                          name="K-S pts Allocated"
                          stroke="#4f46e5"
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                <h2 className="text-base font-bold text-slate-900 mb-1">
                  Off-Taker Revenue Valuation (PHP)
                </h2>
                <p className="text-xs text-slate-500 mb-4">
                  Estimated PHP value derived from realized off-taker and sales dispatches.
                </p>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="offtakerValuePhp"
                        name="Off-Taker Value (PHP)"
                        stroke="#0284c7"
                        fill="#bae6fd"
                        fillOpacity={0.55}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Category Breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                <div className="flex items-center gap-2 mb-1">
                  <Layers className="w-4 h-4 text-teal-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    Category Weight Breakdown (kg)
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mb-4">
                  Weight totals by waste category.
                </p>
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
                <h2 className="text-base font-bold text-slate-900 mb-1">
                  Category Share &amp; Off-Taker Value
                </h2>
                <p className="text-xs text-slate-500 mb-4">
                  Percentage weight share and estimated PHP off-taker value per category.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 h-72">
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryBreakdown}
                          dataKey="totalWeightKg"
                          nameKey="categoryName"
                          cx="50%"
                          cy="50%"
                          innerRadius={48}
                          outerRadius={82}
                          paddingAngle={3}
                        >
                          {categoryBreakdown.map((entry, idx) => (
                            <Cell
                              key={`${entry.categoryName || 'Uncategorized'}-${idx}`}
                              fill={PIE_COLORS[idx % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="space-y-2.5 overflow-y-auto max-h-64 pr-1">
                    {categoryBreakdown.map((item, idx) => (
                      <div
                        key={`${item.categoryName || 'Uncategorized'}-${idx}`}
                        className="flex items-center justify-between text-xs border-b border-slate-100 pb-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                          />
                          <span className="font-medium text-slate-800 truncate">
                            {item.categoryName}
                          </span>
                        </div>
                        <div className="text-right shrink-0 ml-2">
                          <div className="font-semibold text-slate-900">{item.sharePct}%</div>
                          <div className="text-slate-500">₱{item.offtakerValuePhp.toLocaleString()}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Gate A / Gate B Audit Tables when mode === 'approval-audit' */}
            {mode === 'approval-audit' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">
                      Rejection &amp; Reason Breakdown ({rejections.length})
                    </h2>
                    <span className="text-xs text-slate-500">Gate A &amp; Gate B</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4">Gate A Status</th>
                          <th className="py-3 px-4">Gate B Status</th>
                          <th className="py-3 px-4">Rejection Reason</th>
                          <th className="py-3 px-4 text-right">Count</th>
                          <th className="py-3 px-4 text-right">Weight (kg)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rejections.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-6 px-4 text-center text-slate-500 text-xs">
                              No rejected submissions in this period window.
                            </td>
                          </tr>
                        ) : (
                          rejections.map((item, idx) => (
                            <tr key={`${item.categoryName}-${idx}`} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-medium text-slate-900">{item.categoryName}</td>
                              <td className="py-3 px-4 text-slate-700">{item.submissionStatus}</td>
                              <td className="py-3 px-4 text-slate-700">{item.adminApprovalStatus}</td>
                              <td className="py-3 px-4 text-slate-800">{item.rejectionReason}</td>
                              <td className="py-3 px-4 text-right tabular-nums">{item.rejectedCount}</td>
                              <td className="py-3 px-4 text-right tabular-nums">
                                {Number(item.rejectedWeightKg || 0).toFixed(2)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200">
                      <h2 className="text-base font-bold text-slate-900">
                        Inspector &amp; Admin Audit ({reviewerAudit.length})
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                            <th className="py-3 px-4">Inspector</th>
                            <th className="py-3 px-4">Admin</th>
                            <th className="py-3 px-4 text-right">Total</th>
                            <th className="py-3 px-4 text-right">Rej. %</th>
                            <th className="py-3 px-4 text-right">Avg Hrs</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {reviewerAudit.map((rev, idx) => (
                            <tr key={`${rev.inspectorName}-${rev.adminApproverName}-${idx}`} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-medium text-slate-900">{rev.inspectorName}</td>
                              <td className="py-3 px-4 text-slate-700">{rev.adminApproverName}</td>
                              <td className="py-3 px-4 text-right tabular-nums">{rev.totalSubmissions}</td>
                              <td className="py-3 px-4 text-right tabular-nums">
                                {Number(rev.rejectionRatePct || 0).toFixed(1)}%
                              </td>
                              <td className="py-3 px-4 text-right tabular-nums">
                                {Number(rev.avgTurnaroundHours || 0).toFixed(1)}h
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200">
                      <h2 className="text-base font-bold text-slate-900">
                        Gate B Pending Queue ({pendingQueue.length})
                      </h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                            <th className="py-3 px-4">Member</th>
                            <th className="py-3 px-4">Category</th>
                            <th className="py-3 px-4 text-right">Kg</th>
                            <th className="py-3 px-4 text-right">Waiting</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pendingQueue.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-6 px-4 text-center text-slate-500 text-xs">
                                No submissions waiting in Gate B.
                              </td>
                            </tr>
                          ) : (
                            pendingQueue.map((q) => (
                              <tr key={q.submissionId} className="hover:bg-slate-50">
                                <td className="py-3 px-4 font-medium text-slate-900">
                                  {q.memberName} <span className="text-xs text-slate-500">({q.memberCode})</span>
                                </td>
                                <td className="py-3 px-4 text-slate-700">{q.categoryName}</td>
                                <td className="py-3 px-4 text-right tabular-nums">
                                  {Number(q.actualWeightKg || 0).toFixed(2)}
                                </td>
                                <td className="py-3 px-4 text-right tabular-nums">{q.hoursWaiting}h</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Detailed Actual Ledger */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Actual Ledger ({rows.length} rows)
                </h2>
                <span className="text-xs text-slate-500">
                  Live rows from SQL Server
                </span>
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
                      <th className="py-3 px-4 text-right">Off-Taker Est. (PHP)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row, idx) => (
                      <tr
                        key={`${row.periodLabel}-${row.categoryName}-${idx}`}
                        className={row.isForecast ? 'bg-amber-50/40' : 'hover:bg-slate-50'}
                      >
                        <td className="py-3 px-4 font-medium text-slate-900">{row.periodLabel}</td>
                        <td className="py-3 px-4">
                          {row.isForecast ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                              Forecast
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-800">
                              Verified
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{row.categoryName}</td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {Number(row.submissionsCount || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums font-medium">
                          {Number(row.actualWeightKg || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          {Number(row.tokensEarned || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right tabular-nums">
                          ₱{Number(row.offtakerValuePhp || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}