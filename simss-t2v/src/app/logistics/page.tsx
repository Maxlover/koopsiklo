'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface UserProfile {
  userId: string;
  memberCode: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  roleName: string;
}

interface WarehouseItem {
  inventoryId: string | number;
  categoryName: string;
  totalWeightKg: number;
  lastUpdated: string;
}

interface DispatchItem {
  dispatchId: string;
  dispatchCode: string;
  buyerName: string;
  categoryName: string;
  weightKg: number;
  pricePerKg: number;
  totalAmount: number;
  vehiclePlateNo?: string | null;
  dispatchDate: string;
}

interface LogisticsData {
  user: UserProfile;
  summary: {
    totalStockCategories: number;
    totalCommercialRevenue: number;
    dispatchedOfftakerVolumeKg: number;
  };
  warehouseStock: WarehouseItem[];
  salesDispatches: DispatchItem[];
}

export default function LogisticsWorkspacePage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'stock' | 'dispatches'>('stock');
  const [data, setData] = useState<LogisticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dispatch Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [pricePerKg, setPricePerKg] = useState('');
  const [vehiclePlateNo, setVehiclePlateNo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalMessage, setModalMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchLogisticsData = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/logistics/warehouse-stats', { cache: 'no-store' });
      const json = await res.json();

      if (res.status === 401 || res.status === 403) {
        router.replace('/auth/login');
        return;
      }

      if (!res.ok || !json.success) {
        setError(json.message || 'Failed to load logistics data.');
        return;
      }

      if (json.user?.roleName !== 'WasteBuyer') {
        router.replace('/');
        return;
      }

      setData(json);
    } catch (err) {
      console.error('Failed to load logistics data:', err);
      setError('Network error while loading logistics workspace.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchLogisticsData();
  }, [fetchLogisticsData]);

  const activeStockItem = useMemo(
    () => data?.warehouseStock.find((item) => item.categoryName === selectedCategory) ?? null,
    [data, selectedCategory]
  );

  const estimatedTotalPhp = useMemo(() => {
    const w = parseFloat(weightKg);
    const p = parseFloat(pricePerKg);
    if (Number.isNaN(w) || Number.isNaN(p) || w <= 0 || p <= 0) return 0;
    return w * p;
  }, [weightKg, pricePerKg]);

  const handleOpenDispatchModal = (categoryName = '') => {
    setSelectedCategory(categoryName);
    setBuyerName('');
    setWeightKg('');
    setPricePerKg('');
    setVehiclePlateNo('');
    setModalMessage(null);
    setIsModalOpen(true);
  };

  const handleCreateDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedWeight = parseFloat(weightKg);
    const parsedPrice = parseFloat(pricePerKg);

    if (!selectedCategory || !buyerName.trim() || Number.isNaN(parsedWeight) || parsedWeight <= 0 || Number.isNaN(parsedPrice) || parsedPrice <= 0) {
      setModalMessage({ type: 'error', text: 'Please enter a category, buyer name, valid weight (> 0), and price (> 0).' });
      return;
    }

    if (activeStockItem && parsedWeight > Number(activeStockItem.totalWeightKg)) {
      setModalMessage({
        type: 'error',
        text: `Weight exceeds available stock (${Number(activeStockItem.totalWeightKg).toFixed(2)} kg).`,
      });
      return;
    }

    setSubmitting(true);
    setModalMessage(null);

    try {
      const res = await fetch('/api/logistics/dispatches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoryName: selectedCategory,
          buyerName: buyerName.trim(),
          weightKg: parsedWeight,
          pricePerKg: parsedPrice,
          vehiclePlateNo: vehiclePlateNo.trim() || null,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setModalMessage({ type: 'success', text: `Dispatch ${json.dispatchCode} created successfully!` });
        await fetchLogisticsData();
        setTimeout(() => {
          setIsModalOpen(false);
          setModalMessage(null);
        }, 1000);
      } else {
        setModalMessage({ type: 'error', text: json.message || 'Failed to process dispatch.' });
      }
    } catch {
      setModalMessage({ type: 'error', text: 'Network error processing dispatch.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main className="min-h-screen bg-[#0d1527] text-slate-100 flex items-center justify-center font-sans">
        <div className="text-center space-y-2">
          <p className="text-sm font-bold text-[#00e699]">Authenticating Waste Buyer Session...</p>
          <p className="text-xs text-slate-400">Verifying session privileges against database records.</p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen bg-[#0d1527] text-slate-100 flex items-center justify-center font-sans p-6">
        <div className="bg-rose-950/60 border border-rose-600/50 p-6 rounded-2xl text-center space-y-4 max-w-md">
          <p className="text-rose-300 font-bold text-sm">{error || 'Failed to load workspace data.'}</p>
          <button
            onClick={() => {
              setLoading(true);
              fetchLogisticsData();
            }}
            className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-white transition"
          >
            Retry Connection
          </button>
        </div>
      </main>
    );
  }

  const { user, summary, warehouseStock, salesDispatches } = data;

  return (
    <main className="min-h-screen bg-[#0d1527] text-slate-100 p-6 sm:p-10 font-sans">
      <div className="mx-auto max-w-7xl space-y-8">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#131e36] p-6 rounded-3xl border border-slate-800 shadow-xl">
          <div className="flex items-center gap-4">
            <div className="bg-[#00e699] text-[#0d1527] font-black w-12 h-12 rounded-2xl flex items-center justify-center text-lg shadow-inner">
              {user?.fullName ? user.fullName.charAt(0).toUpperCase() : 'W'}
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#00e699]">
                MRF Bulk Warehouse &amp; Off-taker Sales Workspace
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Logged in as <strong className="text-white">{user.fullName}</strong> ({user.email}) • Code: {user.memberCode}
              </p>
              <span className="inline-block bg-[#00e699]/15 text-[#00e699] border border-[#00e699]/30 text-[10px] font-bold px-2 py-0.5 rounded-md mt-1">
                {user.roleName}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 bg-[#0d1527] p-1.5 rounded-xl border border-slate-800">
              <button
                onClick={() => setActiveTab('stock')}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  activeTab === 'stock' ? 'bg-[#00e699] text-[#0d1527]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Warehouse Stock ({summary.totalStockCategories})
              </button>
              <button
                onClick={() => setActiveTab('dispatches')}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  activeTab === 'dispatches' ? 'bg-[#00e699] text-[#0d1527]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Sales Dispatches ({salesDispatches.length})
              </button>
            </div>

            <Link
              href="/"
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 border border-slate-700 transition flex items-center gap-1"
            >
              🏠 Home
            </Link>

            <button
              onClick={async () => {
                try {
                  await fetch('/api/auth/logout', { method: 'POST' });
                } catch {
                  // ignore
                }
                router.push('/auth/login');
                router.refresh();
              }}
              className="rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-600/50 px-4 py-2.5 text-xs font-bold text-rose-300 transition"
            >
              Sign Out
            </button>
          </div>
        </div>

        {/* Top 3 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800/80 shadow-md space-y-2">
            <p className="text-xs font-semibold text-slate-400">Total Stock Categories</p>
            <p className="text-3xl font-extrabold text-[#00e699] font-mono">{summary.totalStockCategories} active</p>
          </div>

          <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800/80 shadow-md space-y-2">
            <p className="text-xs font-semibold text-slate-400">Total Commercial Revenue</p>
            <p className="text-3xl font-extrabold text-[#00e699] font-mono">
              ₱{Number(summary.totalCommercialRevenue || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>

          <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800/80 shadow-md space-y-2">
            <p className="text-xs font-semibold text-slate-400">Dispatched Off-taker Volume</p>
            <p className="text-3xl font-extrabold text-cyan-400 font-mono">
              {Number(summary.dispatchedOfftakerVolumeKg || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg
            </p>
          </div>
        </div>

        {/* TAB 1: Warehouse Raw Stock Accumulation Grid */}
        {activeTab === 'stock' && (
          <div className="rounded-3xl bg-[#131e36] p-6 sm:p-8 border border-slate-800 shadow-xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">MRF Raw Stock Accumulation</h2>
                <p className="text-xs text-slate-400 mt-0.5">Current stockpiles ready for commercial off-taker dispatch sales.</p>
              </div>

              <button
                onClick={() => handleOpenDispatchModal()}
                className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-4 py-2.5 text-xs font-black text-[#0d1527] shadow transition flex items-center gap-1.5"
              >
                <span>+</span> New Off-taker Dispatch
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {warehouseStock.length === 0 ? (
                <div className="col-span-full py-12 text-center text-slate-500 italic">
                  No warehouse inventory recorded yet.
                </div>
              ) : (
                warehouseStock.map((item) => {
                  const hasStock = Number(item.totalWeightKg) > 0;
                  return (
                    <div key={item.inventoryId} className="rounded-2xl bg-[#0d1527] border border-slate-800 p-6 space-y-6">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="text-lg font-bold text-white">{item.categoryName}</h3>
                          <p className="text-[11px] text-slate-500 mt-1 font-mono">
                            Last updated: {new Date(item.lastUpdated).toLocaleString('en-PH')}
                          </p>
                        </div>
                        <span
                          className={`rounded-md px-2.5 py-0.5 text-[10px] font-bold uppercase border ${
                            hasStock
                              ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]'
                              : 'bg-slate-800 border-slate-700 text-slate-400'
                          }`}
                        >
                          {hasStock ? 'In Stock' : 'Empty'}
                        </span>
                      </div>

                      <div className="bg-[#131e36] border border-slate-800/80 rounded-xl p-5 flex items-center justify-between">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Accumulated Stock</p>
                          <p className="text-3xl font-extrabold text-[#00e699] font-mono mt-1">
                            {Number(item.totalWeightKg).toFixed(2)}{' '}
                            <span className="text-sm font-normal text-slate-300">kg</span>
                          </p>
                        </div>

                        <button
                          disabled={!hasStock}
                          onClick={() => handleOpenDispatchModal(item.categoryName)}
                          className="rounded-xl bg-[#00e699] hover:bg-[#00c885] disabled:opacity-40 disabled:cursor-not-allowed px-4 py-2.5 text-xs font-black text-[#0d1527] transition shadow"
                        >
                          Dispatch Bulk
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Commercial Sales Dispatches Audit Table */}
        {activeTab === 'dispatches' && (
          <div className="rounded-3xl bg-[#131e36] p-6 sm:p-8 border border-slate-800 shadow-xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Commercial Off-taker Sales Audit Log</h2>
                <p className="text-xs text-slate-400 mt-0.5">Historical records of B2B waste dispatches and revenue realizations.</p>
              </div>

              <button
                onClick={() => handleOpenDispatchModal()}
                className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-4 py-2.5 text-xs font-black text-[#0d1527] shadow transition flex items-center gap-1.5"
              >
                <span>+</span> New Off-taker Dispatch
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                    <th className="py-3.5 px-4">Dispatch Code</th>
                    <th className="py-3.5 px-4">Commercial Buyer</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4 text-center">Weight</th>
                    <th className="py-3.5 px-4 text-center">Price / Kg</th>
                    <th className="py-3.5 px-4 text-right">Total Revenue</th>
                    <th className="py-3.5 px-4 text-right">Dispatch Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/50 text-slate-200">
                  {salesDispatches.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500 italic">
                        No off-taker sales dispatches logged yet.
                      </td>
                    </tr>
                  ) : (
                    salesDispatches.map((d) => (
                      <tr key={d.dispatchId} className="hover:bg-slate-800/30 transition">
                        <td className="py-4 px-4 font-mono font-bold text-[#00e699]">{d.dispatchCode}</td>
                        <td className="py-4 px-4">
                          <p className="font-bold text-white">{d.buyerName}</p>
                          {d.vehiclePlateNo && (
                            <p className="text-[10px] text-slate-400 font-mono">Plate: {d.vehiclePlateNo}</p>
                          )}
                        </td>
                        <td className="py-4 px-4 text-slate-300">{d.categoryName}</td>
                        <td className="py-4 px-4 text-center font-mono font-bold">
                          {Number(d.weightKg).toFixed(2)} kg
                        </td>
                        <td className="py-4 px-4 text-center font-mono text-slate-300">
                          ₱{Number(d.pricePerKg).toFixed(2)}
                        </td>
                        <td className="py-4 px-4 text-right font-mono font-bold text-[#00e699] text-sm">
                          ₱{Number(d.totalAmount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-4 px-4 text-right text-slate-400 font-mono">
                          {new Date(d.dispatchDate).toLocaleDateString('en-PH')}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* NEW OFF-TAKER DISPATCH MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#131e36] border border-slate-800 p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <span className="text-[10px] uppercase font-bold text-[#00e699] tracking-widest block">
                  Commercial B2B Sale
                </span>
                <h3 className="text-xl font-black text-white">Create Off-taker Dispatch</h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-white text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {modalMessage && (
              <div
                className={`p-3.5 rounded-xl border text-xs font-bold ${
                  modalMessage.type === 'success'
                    ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]'
                    : 'bg-rose-950/80 border-rose-600/50 text-rose-300'
                }`}
              >
                {modalMessage.text}
              </div>
            )}

            <form onSubmit={handleCreateDispatch} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                  Waste Category
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white focus:outline-none focus:border-[#00e699]"
                  required
                >
                  <option value="">-- Select Category --</option>
                  {warehouseStock.map((cat) => (
                    <option key={cat.inventoryId} value={cat.categoryName}>
                      {cat.categoryName} ({Number(cat.totalWeightKg).toFixed(2)} kg available)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                  Buyer / Company Name
                </label>
                <input
                  type="text"
                  placeholder="e.g., GIA / San Miguel Recycling Corp"
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white focus:outline-none focus:border-[#00e699]"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                    Weight (Kg)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={activeStockItem ? Number(activeStockItem.totalWeightKg) : undefined}
                    placeholder="e.g., 250.00"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white font-mono focus:outline-none focus:border-[#00e699]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                    Price / Kg (₱)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="e.g., 12.50"
                    value={pricePerKg}
                    onChange={(e) => setPricePerKg(e.target.value)}
                    className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white font-mono focus:outline-none focus:border-[#00e699]"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                  Vehicle Plate No. (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., NAK-8842"
                  value={vehiclePlateNo}
                  onChange={(e) => setVehiclePlateNo(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-sm text-white focus:outline-none focus:border-[#00e699]"
                />
              </div>

              <div className="rounded-xl bg-[#0d1527] border border-slate-800 px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-400">Estimated Dispatch Total</span>
                <span className="text-sm font-mono font-extrabold text-[#00e699]">
                  ₱{estimatedTotalPhp.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 rounded-xl bg-slate-800 hover:bg-slate-700 py-3 text-xs font-bold text-slate-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-[2] rounded-xl bg-[#00e699] hover:bg-[#00c885] disabled:opacity-60 py-3 text-xs font-black text-[#0d1527] shadow transition"
                >
                  {submitting ? 'Processing...' : 'Confirm Dispatch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}