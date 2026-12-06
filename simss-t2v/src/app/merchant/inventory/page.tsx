'use client';

import { useState, useEffect, useMemo } from 'react';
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

interface RewardItem {
  rewardId: string;
  rewardName: string;
  rewardType: string;
  tokenCost: number;
  tokenCostForNonMember: number | null;
  voucherExpiryDate: string;
  isForMemberOnly: boolean;
  stockQuantity: number;
  isActive: boolean;
  imageUrl: string | null;
  createdDate: string;
}

type SortColumn = 'rewardName' | 'rewardType' | 'isForMemberOnly' | 'isActive' | 'tokenCost' | 'tokenCostForNonMember' | 'stockQuantity' | 'voucherExpiryDate' | 'createdDate';
type SortDirection = 'asc' | 'desc';

export default function PartnerMerchantWorkspace() {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [searchQuery, setSearchQuery] = useState('');

  // Per-Column Filter State
  const [columnFilters, setColumnFilters] = useState({
    rewardName: '',
    rewardType: '',
    isForMemberOnly: 'ALL',
    isActive: 'ALL',
    tokenCost: '',
    tokenCostForNonMember: '',
    stockQuantity: '',
    voucherExpiryDate: '',
    createdDate: '',
  });

  // Sorting State
  const [sortColumn, setSortColumn] = useState<SortColumn>('createdDate');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // User Session & Role Verification State
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<RewardItem[]>([]);
  const [totalCatalogItems, setTotalCatalogItems] = useState(0);
  const [totalFulfilledScans, setTotalFulfilledScans] = useState(0);
  const [totalReimbursementPts, setTotalReimbursementPts] = useState(0);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<RewardItem | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    rewardName: '',
    rewardType: 'Eco-Refill Goods',
    tokenCost: '',
    tokenCostForNonMember: '',
    voucherExpiryDate: '',
    isForMemberOnly: false,
    stockQuantity: '',
    imageUrl: '',
  });

  const fetchInventoryAndAuth = async () => {
    try {
      setAuthChecking(true);
      const res = await fetch('/api/merchant/inventory', { cache: 'no-store' });
      const json = await res.json();

      if (!res.ok || !json.success) {
        if (res.status === 401 || res.status === 403) {
          alert(json.message || 'Access Denied: Requires MerchantInventoryManager role.');
          router.push('/auth/login');
        } else {
          router.push('/');
        }
        return;
      }

      if (json.user.roleName !== 'MerchantInventoryManager') {
        alert('Access Denied: Restricted to Merchant Inventory Managers.');
        router.push('/');
        return;
      }

      setProfile(json.user);
      setItems(json.items);
      setTotalCatalogItems(json.totalCatalogItems);
      setTotalFulfilledScans(json.totalFulfilledScans);
      setTotalReimbursementPts(json.totalReimbursementPts);
      setAuthChecking(false);
    } catch (err) {
      console.error('Failed to load merchant workspace:', err);
      router.push('/auth/login');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchInventoryAndAuth();
  }, []);

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const openAddModal = () => {
    setEditingItem(null);
    setFormError(null);
    setFormData({
      rewardName: '',
      rewardType: 'Eco-Refill Goods',
      tokenCost: '',
      tokenCostForNonMember: '',
      voucherExpiryDate: '',
      isForMemberOnly: false,
      stockQuantity: '',
      imageUrl: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: RewardItem) => {
    setEditingItem(item);
    setFormError(null);
    let formattedDate = '';
    if (item.voucherExpiryDate) {
      const d = new Date(item.voucherExpiryDate);
      if (!isNaN(d.getTime())) {
        formattedDate = d.toISOString().split('T')[0];
      }
    }

    setFormData({
      rewardName: item.rewardName,
      rewardType: item.rewardType,
      tokenCost: item.tokenCost.toString(),
      tokenCostForNonMember: item.tokenCostForNonMember !== null ? item.tokenCostForNonMember.toString() : '',
      voucherExpiryDate: formattedDate,
      isForMemberOnly: item.isForMemberOnly,
      stockQuantity: item.stockQuantity.toString(),
      imageUrl: item.imageUrl || '',
    });
    setIsModalOpen(true);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormData((prev) => ({ ...prev, imageUrl: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = formData.rewardName.trim().toLowerCase();

    const isDuplicate = items.some((item) => {
      if (editingItem && item.rewardId === editingItem.rewardId) {
        return false;
      }
      return (
        item.rewardName.trim().toLowerCase() === trimmedName &&
        item.rewardType === formData.rewardType
      );
    });

    if (isDuplicate) {
      setFormError(`A reward item with the name "${formData.rewardName.trim()}" under category "${formData.rewardType}" already exists in the inventory.`);
      return;
    }

    const memberCost = parseFloat(formData.tokenCost) || 0;
    const hasNonMemberCost = formData.tokenCostForNonMember.trim() !== '';
    const nonMemberCost = hasNonMemberCost ? parseFloat(formData.tokenCostForNonMember) : null;

    if (nonMemberCost !== null && nonMemberCost <= memberCost) {
      setFormError(`Non-Member Cost (${nonMemberCost} pts) must be strictly greater than Member Cost (${memberCost} pts).`);
      return;
    }

    try {
      const res = await fetch('/api/merchant/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rewardId: editingItem?.rewardId || null,
          rewardName: formData.rewardName,
          rewardType: formData.rewardType,
          tokenCost: memberCost,
          tokenCostForNonMember: nonMemberCost,
          voucherExpiryDate: formData.voucherExpiryDate || null,
          isForMemberOnly: formData.isForMemberOnly,
          stockQuantity: parseInt(formData.stockQuantity) || 0,
          imageUrl: formData.imageUrl || null,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setIsModalOpen(false);
        fetchInventoryAndAuth();
      } else {
        setFormError(json.message || 'Failed to save reward item.');
      }
    } catch (err) {
      console.error('Failed to save reward item:', err);
      setFormError('Network error while saving reward item.');
    }
  };

  const handleToggleStatus = async (rewardId: string, currentStatus: boolean) => {
    try {
      await fetch('/api/merchant/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rewardId,
          isActive: !currentStatus,
          action: 'TOGGLE_STATUS',
        }),
      });
      fetchInventoryAndAuth();
    } catch (err) {
      console.error('Failed to toggle status:', err);
    }
  };

  // Filtered and Sorted Items
  const filteredAndSortedItems = useMemo(() => {
    const filtered = items.filter((item) => {
      const globalQuery = searchQuery.toLowerCase();
      const matchesGlobal =
        !globalQuery ||
        String(item.rewardName || '').toLowerCase().includes(globalQuery) ||
        String(item.rewardType || '').toLowerCase().includes(globalQuery);

      const matchesName = !columnFilters.rewardName || String(item.rewardName || '').toLowerCase().includes(columnFilters.rewardName.toLowerCase());
      const matchesType = !columnFilters.rewardType || String(item.rewardType || '').toLowerCase().includes(columnFilters.rewardType.toLowerCase());
      
      const matchesMemberOnly =
        columnFilters.isForMemberOnly === 'ALL' ||
        (columnFilters.isForMemberOnly === 'YES' && item.isForMemberOnly) ||
        (columnFilters.isForMemberOnly === 'NO' && !item.isForMemberOnly);

      const matchesStatus =
        columnFilters.isActive === 'ALL' ||
        (columnFilters.isActive === 'ACTIVE' && item.isActive) ||
        (columnFilters.isActive === 'INACTIVE' && !item.isActive);

      const matchesCost = !columnFilters.tokenCost || String(item.tokenCost).includes(columnFilters.tokenCost);
      const matchesNonMemberCost = !columnFilters.tokenCostForNonMember || (item.tokenCostForNonMember !== null && String(item.tokenCostForNonMember).includes(columnFilters.tokenCostForNonMember));
      const matchesStock = !columnFilters.stockQuantity || String(item.stockQuantity).includes(columnFilters.stockQuantity);
      const matchesExpiry = !columnFilters.voucherExpiryDate || (item.voucherExpiryDate && new Date(item.voucherExpiryDate).toLocaleDateString().includes(columnFilters.voucherExpiryDate));
      const matchesCreated = !columnFilters.createdDate || (item.createdDate && item.createdDate.includes(columnFilters.createdDate));

      return (
        matchesGlobal &&
        matchesName &&
        matchesType &&
        matchesMemberOnly &&
        matchesStatus &&
        matchesCost &&
        matchesNonMemberCost &&
        matchesStock &&
        matchesExpiry &&
        matchesCreated
      );
    });

    return filtered.sort((a, b) => {
      let valA: any = a[sortColumn];
      let valB: any = b[sortColumn];

      if (sortColumn === 'voucherExpiryDate' || sortColumn === 'createdDate') {
        valA = valA ? new Date(valA).getTime() : 0;
        valB = valB ? new Date(valB).getTime() : 0;
      } else if (typeof valA === 'string') {
        valA = valA.toLowerCase();
        valB = valB.toLowerCase();
      } else if (valA === null || valA === undefined) {
        valA = sortDirection === 'asc' ? Infinity : -Infinity;
      } else if (valB === null || valB === undefined) {
        valB = sortDirection === 'asc' ? Infinity : -Infinity;
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [items, searchQuery, columnFilters, sortColumn, sortDirection]);

  if (authChecking) {
    return (
      <main className="min-h-screen bg-[#0b1329] text-slate-100 flex items-center justify-center font-sans">
        <div className="text-center space-y-3">
          <div className="text-xl font-bold text-[#ffb703]">Authenticating Merchant Inventory Manager...</div>
          <p className="text-xs text-slate-400">Verifying session privileges against database records.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0b1329] text-slate-100 p-6 sm:p-10 font-sans">
      <div className="mx-auto max-w-7xl space-y-6">
        
        {/* CURRENT USER PROFILE & HEADER BAR */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-[#121c38] p-6 rounded-3xl border border-slate-800 shadow-xl gap-4">
          <div className="flex items-center gap-4">
            <div className="bg-[#ffb703] text-[#0b1329] font-black w-12 h-12 rounded-2xl flex items-center justify-center text-lg shadow-inner">
              {profile?.fullName ? profile.fullName.charAt(0) : 'M'}
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">{profile?.fullName || 'Merchant Inventory Manager'}</h1>
              <p className="text-xs text-slate-400">{profile?.email || 'inventory.manager@trash2valu.local'} • Code: {profile?.memberCode}</p>
              <span className="inline-block bg-[#ffb703]/15 text-[#ffb703] border border-[#ffb703]/30 text-[10px] font-bold px-2 py-0.5 rounded-md mt-1">
                {profile?.roleName || 'MerchantInventoryManager'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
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

        {/* Metric Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-[#121c38] p-6 border border-slate-800/80 shadow-lg">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Stock Catalog Items</p>
            <p className="text-3xl font-black text-[#00e699] mt-2">{totalCatalogItems} <span className="text-sm font-normal">items</span></p>
          </div>
          <div className="rounded-2xl bg-[#121c38] p-6 border border-slate-800/80 shadow-lg">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Fulfilled Customer Vouchers</p>
            <p className="text-3xl font-black text-[#ffb703] mt-2">{totalFulfilledScans} <span className="text-sm font-normal">scans</span></p>
          </div>
          <div className="rounded-2xl bg-[#121c38] p-6 border border-slate-800/80 shadow-lg">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Reimbursement Value</p>
            <p className="text-3xl font-black text-[#38bdf8] mt-2">{totalReimbursementPts} <span className="text-sm font-normal">pts</span></p>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="rounded-2xl bg-[#121c38] p-6 border border-slate-800 shadow-xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-100">Store Reward Goods Inventory</h2>
              <p className="text-xs text-slate-400 mt-0.5">Configure non-cash items available for member point redemptions.</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center rounded-xl bg-[#0b1329] p-1 border border-slate-800">
                <button
                  onClick={() => setViewMode('card')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === 'card' ? 'bg-[#ffb703] text-[#0b1329]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Card View
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === 'table' ? 'bg-[#ffb703] text-[#0b1329]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Table View
                </button>
              </div>

              <input
                type="text"
                placeholder="Global search item or category..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00e699] w-48 sm:w-64"
              />

              <button
                onClick={openAddModal}
                className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-4 py-2 text-xs font-extrabold text-[#0b1329] shadow transition"
              >
                + Add New Reward
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-20 text-center text-slate-400 text-sm">Loading reward goods...</div>
          ) : (
            <>
              {viewMode === 'card' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredAndSortedItems.map((item) => (
                    <div
                      key={item.rewardId}
                      className="rounded-2xl bg-[#0b1329] border border-slate-800 p-5 space-y-4 flex flex-col justify-between hover:border-slate-700 transition"
                    >
                      <div className="space-y-3">
                        {item.imageUrl && (
                          <div className="h-40 w-full overflow-hidden rounded-xl bg-slate-900 border border-slate-800 mb-3">
                            <img 
                              src={item.imageUrl} 
                              alt={item.rewardName} 
                              className="h-full w-full object-cover transition hover:scale-105" 
                            />
                          </div>
                        )}

                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="rounded-md bg-[#162744] text-[#38bdf8] border border-[#38bdf8]/30 px-2.5 py-0.5 text-[10px] font-bold">
                            {item.rewardType}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {item.isForMemberOnly && (
                              <span className="rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold">
                                Member Only
                              </span>
                            )}
                            <button
                              onClick={() => handleToggleStatus(item.rewardId, item.isActive)}
                              className={`rounded-md px-2.5 py-0.5 text-[10px] font-bold border transition ${
                                item.isActive
                                  ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]'
                                  : 'bg-rose-950/60 border-rose-600/40 text-rose-400'
                              }`}
                            >
                              {item.isActive ? 'Active' : 'Inactive'}
                            </button>
                          </div>
                        </div>

                        <div>
                          <h3 className="text-base font-bold text-white line-clamp-1">{item.rewardName}</h3>
                          <div className="flex justify-between items-center text-[10px] text-slate-400 mt-1">
                            <span>Created: <strong className="text-slate-200">{item.createdDate || 'N/A'}</strong></span>
                            <span>Expires: <strong className="text-slate-200">{item.voucherExpiryDate ? new Date(item.voucherExpiryDate).toLocaleDateString() : 'N/A'}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 border-t border-slate-800/80 pt-3">
                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <span className="text-[9px] text-slate-400 block font-semibold uppercase">Member Cost</span>
                            <span className="text-sm font-black text-[#ffb703]">{item.tokenCost} <span className="text-[10px] font-normal">pts</span></span>
                          </div>
                          <div>
                            <span className="text-[9px] text-slate-400 block font-semibold uppercase">Non-Member</span>
                            <span className="text-sm font-black text-slate-300">{item.tokenCostForNonMember !== null ? `${item.tokenCostForNonMember} pts` : 'N/A'}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-[9px] text-slate-400 block font-semibold uppercase">Stock</span>
                            <span className="text-sm font-black text-[#00e699]">{item.stockQuantity} <span className="text-[10px] font-normal">pcs</span></span>
                          </div>
                        </div>

                        <button
                          onClick={() => openEditModal(item)}
                          className="w-full rounded-xl bg-[#162544] hover:bg-[#1f335c] border border-slate-700 py-2 text-xs font-bold text-slate-200 transition"
                        >
                          Edit Item Details
                        </button>
                      </div>
                    </div>
                  ))}

                  {filteredAndSortedItems.length === 0 && (
                    <div className="col-span-full py-16 text-center text-slate-500 italic text-sm">
                      No reward items found matching your filter criteria.
                    </div>
                  )}
                </div>
              )}

              {viewMode === 'table' && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                        <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('rewardName')}>
                          Title {sortColumn === 'rewardName' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('rewardType')}>
                          Category {sortColumn === 'rewardType' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('isForMemberOnly')}>
                          Restrictions {sortColumn === 'isForMemberOnly' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('isActive')}>
                          Status {sortColumn === 'isActive' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 text-center cursor-pointer hover:text-white" onClick={() => handleSort('tokenCost')}>
                          Member Cost {sortColumn === 'tokenCost' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 text-center cursor-pointer hover:text-white" onClick={() => handleSort('tokenCostForNonMember')}>
                          Non-Member Cost {sortColumn === 'tokenCostForNonMember' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 text-center cursor-pointer hover:text-white" onClick={() => handleSort('stockQuantity')}>
                          Stock {sortColumn === 'stockQuantity' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('createdDate')}>
                          Date Created {sortColumn === 'createdDate' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('voucherExpiryDate')}>
                          Expiry {sortColumn === 'voucherExpiryDate' && (sortDirection === 'asc' ? '▲' : '▼')}
                        </th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                      {/* Column Filter Row */}
                      <tr className="border-b border-slate-800 bg-[#0b1329]/50">
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Filter title..."
                            value={columnFilters.rewardName}
                            onChange={(e) => setColumnFilters({ ...columnFilters, rewardName: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal"
                          />
                        </th>
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Filter category..."
                            value={columnFilters.rewardType}
                            onChange={(e) => setColumnFilters({ ...columnFilters, rewardType: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal"
                          />
                        </th>
                        <th className="py-2 px-3">
                          <select
                            value={columnFilters.isForMemberOnly}
                            onChange={(e) => setColumnFilters({ ...columnFilters, isForMemberOnly: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal"
                          >
                            <option value="ALL">All</option>
                            <option value="YES">Member Only</option>
                            <option value="NO">Open</option>
                          </select>
                        </th>
                        <th className="py-2 px-3">
                          <select
                            value={columnFilters.isActive}
                            onChange={(e) => setColumnFilters({ ...columnFilters, isActive: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal"
                          >
                            <option value="ALL">All</option>
                            <option value="ACTIVE">Active</option>
                            <option value="INACTIVE">Inactive</option>
                          </select>
                        </th>
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Cost..."
                            value={columnFilters.tokenCost}
                            onChange={(e) => setColumnFilters({ ...columnFilters, tokenCost: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal text-center"
                          />
                        </th>
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Non-member..."
                            value={columnFilters.tokenCostForNonMember}
                            onChange={(e) => setColumnFilters({ ...columnFilters, tokenCostForNonMember: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal text-center"
                          />
                        </th>
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Stock..."
                            value={columnFilters.stockQuantity}
                            onChange={(e) => setColumnFilters({ ...columnFilters, stockQuantity: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal text-center"
                          />
                        </th>
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Created..."
                            value={columnFilters.createdDate}
                            onChange={(e) => setColumnFilters({ ...columnFilters, createdDate: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal"
                          />
                        </th>
                        <th className="py-2 px-3">
                          <input
                            type="text"
                            placeholder="Expiry..."
                            value={columnFilters.voucherExpiryDate}
                            onChange={(e) => setColumnFilters({ ...columnFilters, voucherExpiryDate: e.target.value })}
                            className="w-full rounded bg-[#0b1329] border border-slate-700 px-2 py-1 text-[11px] text-white font-normal"
                          />
                        </th>
                        <th className="py-2 px-3 text-right">
                          <button
                            onClick={() => setColumnFilters({ rewardName: '', rewardType: '', isForMemberOnly: 'ALL', isActive: 'ALL', tokenCost: '', tokenCostForNonMember: '', stockQuantity: '', voucherExpiryDate: '', createdDate: '' })}
                            className="text-[10px] text-slate-400 hover:text-white underline"
                          >
                            Reset
                          </button>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50 text-slate-200">
                      {filteredAndSortedItems.map((item) => (
                        <tr key={item.rewardId} className="hover:bg-slate-800/30 transition">
                          <td className="py-3.5 px-4 font-bold text-white flex items-center gap-3">
                            {item.imageUrl && (
                              <img src={item.imageUrl} alt="" className="w-8 h-8 rounded-lg object-cover border border-slate-700 flex-none" />
                            )}
                            <span className="line-clamp-1">{item.rewardName}</span>
                          </td>
                          <td className="py-3.5 px-4 text-[#38bdf8] font-mono">{item.rewardType}</td>
                          <td className="py-3.5 px-4">
                            {item.isForMemberOnly ? (
                              <span className="rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold">
                                Member Only
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[10px]">Open to All</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <button
                              onClick={() => handleToggleStatus(item.rewardId, item.isActive)}
                              className={`rounded-md px-2.5 py-0.5 text-[10px] font-bold border transition ${
                                item.isActive
                                  ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]'
                                  : 'bg-rose-950/60 border-rose-600/40 text-rose-400'
                              }`}
                            >
                              {item.isActive ? 'Active' : 'Inactive'}
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-[#ffb703]">{item.tokenCost} pts</td>
                          <td className="py-3.5 px-4 text-center font-bold text-slate-300">
                            {item.tokenCostForNonMember !== null ? `${item.tokenCostForNonMember} pts` : '-'}
                          </td>
                          <td className="py-3.5 px-4 text-center font-bold text-white">{item.stockQuantity} pcs</td>
                          <td className="py-3.5 px-4 text-slate-400">{item.createdDate || 'N/A'}</td>
                          <td className="py-3.5 px-4 text-slate-400">
                            {item.voucherExpiryDate ? new Date(item.voucherExpiryDate).toLocaleDateString() : 'N/A'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => openEditModal(item)}
                              className="rounded-lg bg-[#162544] hover:bg-[#1f335c] border border-slate-700 px-3.5 py-1 text-xs font-bold text-slate-200 transition"
                            >
                              Edit
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredAndSortedItems.length === 0 && (
                        <tr>
                          <td colSpan={10} className="py-8 text-center text-slate-500 italic">
                            No reward items found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* MODAL: ADD / EDIT REWARD ITEM */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#121c38] border border-slate-700 p-6 shadow-2xl space-y-5">
            <h3 className="text-lg font-extrabold text-[#ffb703]">
              {editingItem ? 'Edit Reward Item' : 'Add New Reward Item'}
            </h3>

            {formError && (
              <div className="rounded-xl bg-rose-950/80 border border-rose-500/50 px-3.5 py-2.5 text-xs font-bold text-rose-300">
                ⚠️ {formError}
              </div>
            )}

            <form onSubmit={handleSaveReward} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Item Title / Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Coop Rice Pass Voucher (5 kg)"
                  value={formData.rewardName}
                  onChange={(e) => setFormData({ ...formData, rewardName: e.target.value })}
                  className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb703]"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Upload Product Image</label>
                <div className="flex items-center gap-4">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="w-full text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#162544] file:text-[#ffb703] hover:file:bg-[#1f335c] cursor-pointer bg-[#0b1329] border border-slate-700 rounded-xl"
                  />
                  {formData.imageUrl && (
                    <img 
                      src={formData.imageUrl} 
                      alt="Preview" 
                      className="w-10 h-10 rounded-lg object-cover border border-slate-700 flex-none" 
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Category / Type</label>
                  <select
                    value={formData.rewardType}
                    onChange={(e) => setFormData({ ...formData, rewardType: e.target.value })}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-3.5 py-2.5 text-white focus:outline-none focus:border-[#ffb703]"
                  >
                    <option value="Eco-Refill Goods">Eco-Refill Goods</option>
                    <option value="Coop Groceries">Coop Groceries</option>
                    <option value="Utility Bill Offsets">Utility Bill Offsets</option>
                    <option value="Partner Store Voucher">Partner Store Voucher</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Voucher Expiry Date</label>
                  <input
                    type="date"
                    value={formData.voucherExpiryDate}
                    onChange={(e) => setFormData({ ...formData, voucherExpiryDate: e.target.value })}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-3.5 py-2.5 text-white focus:outline-none focus:border-[#ffb703]"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Defaults to 1 month if left blank[cite: 4]</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Member Cost (pts)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="100"
                    value={formData.tokenCost}
                    onChange={(e) => setFormData({ ...formData, tokenCost: e.target.value })}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb703]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Non-Member Cost</label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Optional"
                    value={formData.tokenCostForNonMember}
                    onChange={(e) => setFormData({ ...formData, tokenCostForNonMember: e.target.value })}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb703]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold sm:mb-1">Stock (pcs)</label>
                  <input
                    type="number"
                    required
                    placeholder="50"
                    value={formData.stockQuantity}
                    onChange={(e) => setFormData({ ...formData, stockQuantity: e.target.value })}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-[#ffb703]"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isForMemberOnly"
                  checked={formData.isForMemberOnly}
                  onChange={(e) => setFormData({ ...formData, isForMemberOnly: e.target.checked })}
                  className="w-4 h-4 rounded accent-[#ffb703]"
                />
                <label htmlFor="isForMemberOnly" className="text-slate-300 font-medium cursor-pointer">
                  Restrict item redemption to Cooperative Members Only
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2 font-bold text-slate-300 hover:text-white transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#ffb703] hover:bg-[#e0a100] px-5 py-2 font-extrabold text-[#0b1329] shadow transition"
                >
                  Save Reward
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}