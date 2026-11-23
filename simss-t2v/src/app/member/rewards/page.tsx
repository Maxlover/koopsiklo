'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';

interface RewardItem {
  rewardId: string;
  rewardName: string;
  rewardType: string;
  tokenCost: number;
  tokenCostForNonMember: number | null;
  voucherExpiryDate: string | null;
  isForMemberOnly: boolean;
  stockQuantity: number;
  isActive: boolean;
  imageUrl: string | null;
}

interface IssuedVoucher {
  voucherId: string;
  voucherCode: string;
  rewardName: string;
  quantity: number;
  tokenCost: number;
  memberName: string;
  memberCode: string;
  newBalance: number;
  expiresAt: string;
}

export default function MemberRedemptionCatalog() {
  const [rewards, setRewards] = useState<RewardItem[]>([]);
  const [memberBalance, setMemberBalance] = useState<number>(0);
  const [activeMemberId, setActiveMemberId] = useState<string>('');
  const [memberName, setMemberName] = useState<string>('');
  const [memberCode, setMemberCode] = useState<string>('');
  const [isVerifiedCoopMember, setIsVerifiedCoopMember] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);

  // Search, Filter & Sort States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'COST_ASC' | 'COST_DESC'>('NEWEST');
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | 'AFFORDABLE' | 'IN_STOCK' | 'MEMBER_ONLY'>('ALL');

  // Redemption Quantity State mapped by rewardId (default: 1)
  const [quantities, setQuantities] = useState<{ [key: string]: number }>({});

  // Modal / Issued Voucher State
  const [isProcessing, setIsProcessing] = useState(false);
  const [issuedVoucher, setIssuedVoucher] = useState<IssuedVoucher | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        // 1. Fetch member session details & coop verification status
        const sessionRes = await fetch('/api/member/session-info', { cache: 'no-store' });
        const sessionJson = await sessionRes.json();

        if (sessionJson.success && sessionJson.member) {
          setActiveMemberId(sessionJson.member.userId);
          setMemberName(sessionJson.member.fullName || '');
          setMemberCode(sessionJson.member.memberCode || '');
          setMemberBalance(Number(sessionJson.member.totalTokenBalance || 0));
          setIsVerifiedCoopMember(Boolean(sessionJson.member.isVerifiedCoopMember));
        } else {
          setErrorMsg(sessionJson.message || 'Session expired or not found.');
        }

        // 2. Fetch inventory catalog
        const catalogRes = await fetch('/api/merchant/inventory', { cache: 'no-store' });
        const catalogJson = await catalogRes.json();
        if (catalogJson.success) {
          const activeItems = catalogJson.items.filter((i: RewardItem) => i.isActive);
          setRewards(activeItems);

          // Initialize default quantity to 1 for all items
          const initialQtys: { [key: string]: number } = {};
          activeItems.forEach((item: RewardItem) => {
            initialQtys[item.rewardId] = 1;
          });
          setQuantities(initialQtys);
        }
      } catch (err) {
        console.error('Failed to load catalog or session:', err);
        setErrorMsg('Network error while loading data.');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, []);

  // Extract unique reward categories dynamically
  const categories = useMemo(() => {
    const types = rewards
      .map((item) => String(item.rewardType ?? '').trim())
      .filter((type) => type.length > 0);
    return Array.from(new Set(types)).sort();
  }, [rewards]);

  // Filtered & Sorted Rewards List (Null-safe)
  const filteredRewards = useMemo(() => {
    const query = String(searchQuery ?? '').trim().toLowerCase();

    const filtered = rewards.filter((item) => {
      const name = String(item?.rewardName ?? '').toLowerCase();
      const type = String(item?.rewardType ?? '').toLowerCase();

      // 1. Search Query Check
      const matchesSearch = !query || name.includes(query) || type.includes(query);

      // 2. Category Dropdown Check
      const matchesCategory =
        selectedCategory === 'ALL' ||
        String(item?.rewardType ?? '').trim() === selectedCategory;

      // 3. Availability / Eligibility Check
      const unitCost =
        !isVerifiedCoopMember && item.tokenCostForNonMember !== null
          ? item.tokenCostForNonMember
          : item.tokenCost;
      const isNonMemberMissingCost = !isVerifiedCoopMember && item.tokenCostForNonMember === null;
      const isBlockedForNonMember = (item.isForMemberOnly && !isVerifiedCoopMember) || isNonMemberMissingCost;

      let matchesAvailability = true;
      if (availabilityFilter === 'AFFORDABLE') {
        matchesAvailability = memberBalance >= unitCost && item.stockQuantity > 0 && !isBlockedForNonMember;
      } else if (availabilityFilter === 'IN_STOCK') {
        matchesAvailability = item.stockQuantity > 0;
      } else if (availabilityFilter === 'MEMBER_ONLY') {
        matchesAvailability = Boolean(item.isForMemberOnly);
      }

      return matchesSearch && matchesCategory && matchesAvailability;
    });

    // 4. Sort Items
    if (sortBy === 'NEWEST') {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      const aUnavailable = !isVerifiedCoopMember && a.tokenCostForNonMember === null;
      const bUnavailable = !isVerifiedCoopMember && b.tokenCostForNonMember === null;

      // Push unavailable non-member items to the end when sorting by cost
      if (aUnavailable && !bUnavailable) return 1;
      if (!aUnavailable && bUnavailable) return -1;

      const costA =
        !isVerifiedCoopMember && a.tokenCostForNonMember !== null
          ? a.tokenCostForNonMember
          : a.tokenCost;
      const costB =
        !isVerifiedCoopMember && b.tokenCostForNonMember !== null
          ? b.tokenCostForNonMember
          : b.tokenCost;

      return sortBy === 'COST_ASC' ? costA - costB : costB - costA;
    });
  }, [rewards, searchQuery, selectedCategory, availabilityFilter, sortBy, isVerifiedCoopMember, memberBalance]);

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setAvailabilityFilter('ALL');
    setSortBy('NEWEST');
  };

  const handleQuantityChange = (rewardId: string, value: number, maxStock: number) => {
    const qty = Math.max(1, Math.min(value, maxStock));
    setQuantities((prev) => ({ ...prev, [rewardId]: qty }));
  };

  const handleRedeem = async (reward: RewardItem) => {
    if (!activeMemberId) {
      setErrorMsg('Active session required.');
      return;
    }

    const qty = quantities[reward.rewardId] || 1;
    const unitCost = (!isVerifiedCoopMember && reward.tokenCostForNonMember !== null)
      ? reward.tokenCostForNonMember
      : reward.tokenCost;
    const totalEffectiveCost = unitCost * qty;

    if (memberBalance < totalEffectiveCost) {
      setErrorMsg(`Insufficient points balance. You need ${totalEffectiveCost.toFixed(2)} pts but only have ${memberBalance.toFixed(2)} pts.`);
      return;
    }

    if (qty > reward.stockQuantity) {
      setErrorMsg(`Requested quantity exceeds available stock (${reward.stockQuantity} pcs).`);
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/member/vouchers/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: activeMemberId,
          rewardId: reward.rewardId,
          quantity: qty,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setIssuedVoucher(json.voucher);
        setMemberBalance(json.voucher.newBalance);
      } else {
        setErrorMsg(json.message || 'Failed to generate voucher.');
      }
    } catch {
      setErrorMsg('Network error while requesting redemption.');
    } finally {
      setIsProcessing(false);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'ALL' ||
    availabilityFilter !== 'ALL' ||
    sortBy !== 'NEWEST';

  return (
    <main className="min-h-screen bg-[#0d1527] text-slate-100 p-6 sm:p-10 font-sans">
      <div className="mx-auto max-w-6xl space-y-8">
        
        {/* Navigation & Header Bar */}
        <div className="relative overflow-hidden flex flex-wrap items-center justify-between gap-6 bg-gradient-to-br from-[#131e36] via-[#101930] to-[#0d1527] p-8 rounded-3xl border border-slate-800/80 shadow-2xl">
          
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-[#00e699]/10 rounded-full blur-3xl pointer-events-none" />

          <div className="space-y-3 z-10">
            <Link
              href="/member/portal"
              className="inline-flex items-center gap-2 rounded-full bg-[#0d1527]/80 hover:bg-[#00e699]/10 text-slate-300 hover:text-[#00e699] border border-slate-700/60 px-4 py-1.5 text-xs font-bold transition duration-200 shadow-sm"
            >
              <span>←</span> Back to Member Portal Dashboard
            </Link>
            
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] uppercase font-black text-[#00e699] tracking-widest bg-[#004d33]/40 border border-[#00e699]/30 px-2.5 py-0.5 rounded-md">
                🛍️ Member Portal Rewards Store
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                Eco-Store Reward Goods Catalog
              </h1>
            </div>

            <p className="text-sm text-slate-400 max-w-xl">
              Convert your earned environmental recovery points into household groceries, everyday goods, and utility relief vouchers.
            </p>
            
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              {memberName && (
                <div className="inline-flex items-center gap-2 bg-[#0d1527] border border-slate-700/80 px-3.5 py-1.5 rounded-xl text-xs shadow-sm">
                  <span className="text-slate-400">Member:</span>
                  <strong className="text-white font-bold">{memberName}</strong>
                  {memberCode && (
                    <span className="font-mono text-[11px] bg-slate-800 text-[#38bdf8] px-2 py-0.5 rounded">
                      {memberCode}
                    </span>
                  )}
                </div>
              )}

              {isVerifiedCoopMember ? (
                <span className="inline-flex items-center gap-2 bg-[#004d33]/80 text-[#00e699] border border-[#00e699]/40 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-sm">
                  <span className="w-2 h-2 rounded-full bg-[#00e699] animate-pulse" />
                  ✓ Verified Coop Member (Exclusive Member Pricing Active)
                </span>
              ) : (
                <span className="inline-flex items-center gap-2 bg-amber-950/70 text-amber-300 border border-amber-500/40 px-3.5 py-1.5 rounded-xl text-xs font-bold shadow-sm">
                  ⚠️ Non-Verified Coop Member (Standard / Non-Member Pricing Applies)
                </span>
              )}
            </div>
          </div>

          <div className="z-10 rounded-2xl bg-[#0d1527]/90 border border-slate-700/80 px-6 py-4 text-right shadow-inner backdrop-blur-sm">
            <span className="text-[10px] uppercase tracking-widest text-slate-400 font-bold block mb-1">
              Your Available Balance
            </span>
            <span className="text-3xl sm:text-4xl font-black text-[#00e699] font-mono tracking-tight">
              {memberBalance.toFixed(2)} <span className="text-xs text-slate-400 font-normal">pts</span>
            </span>
          </div>
        </div>

        {/* SEARCH, FILTER & SORT BAR */}
        <div className="rounded-2xl bg-[#131e36] border border-slate-800 p-5 space-y-4 shadow-lg">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            {/* Search Input */}
            <div className="md:col-span-5 relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none">
                🔍
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search reward items by name or category..."
                className="w-full rounded-xl bg-[#0d1527] border border-slate-700/80 pl-10 pr-9 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#00e699] transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs font-bold"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Category Dropdown */}
            <div className="md:col-span-3">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filter by category"
                className="w-full rounded-xl bg-[#0d1527] border border-slate-700/80 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#00e699] transition"
              >
                <option value="ALL">All Categories ({rewards.length})</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort Dropdown */}
            <div className="md:col-span-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort reward items"
                className="w-full rounded-xl bg-[#0d1527] border border-slate-700/80 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#00e699] transition"
              >
                <option value="NEWEST">Sort: Newest Items</option>
                <option value="COST_ASC">Points: Low to High</option>
                <option value="COST_DESC">Points: High to Low</option>
              </select>
            </div>

            {/* Reset Button */}
            <div className="md:col-span-2 flex items-center">
              <button
                type="button"
                onClick={resetFilters}
                disabled={!hasActiveFilters}
                className={`w-full rounded-xl py-2.5 px-4 text-xs font-bold border transition ${
                  hasActiveFilters
                    ? 'bg-slate-800 hover:bg-slate-700 text-white border-slate-600'
                    : 'bg-[#0d1527]/50 text-slate-600 border-slate-800 cursor-not-allowed'
                }`}
              >
                Reset
              </button>
            </div>
          </div>

          {/* Quick Filter Pills & Result Counter */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'ALL', label: 'All Rewards' },
                { id: 'AFFORDABLE', label: '✓ Affordable Now' },
                { id: 'IN_STOCK', label: 'In Stock' },
                { id: 'MEMBER_ONLY', label: '⭐ Member Exclusive' },
              ].map((pill) => {
                const isActive = availabilityFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setAvailabilityFilter(pill.id as typeof availabilityFilter)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition border ${
                      isActive
                        ? 'bg-[#00e699] text-[#0d1527] border-[#00e699]'
                        : 'bg-[#0d1527] text-slate-300 border-slate-700/80 hover:border-slate-500'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <span className="text-xs text-slate-400">
              Showing <strong className="text-white">{filteredRewards.length}</strong> of{' '}
              <strong className="text-white">{rewards.length}</strong> items
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="bg-rose-900/40 border border-rose-500/50 text-rose-200 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span>{errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="underline text-slate-400 hover:text-white">Dismiss</button>
          </div>
        )}

        {/* Catalog Grid */}
        {loading ? (
          <div className="py-20 text-center text-slate-400 text-sm">Loading available store items...</div>
        ) : filteredRewards.length === 0 ? (
          <div className="rounded-2xl bg-[#131e36] border border-slate-800 py-16 px-6 text-center space-y-4">
            <p className="text-base font-bold text-white">No reward items match your current search or filters.</p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Try clearing your search term, selecting a different category, or switching back to &quot;All Rewards&quot;.
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-2 rounded-xl bg-[#00e699] hover:bg-[#00c885] text-[#0d1527] px-5 py-2.5 text-xs font-black transition"
              >
                Reset All Filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredRewards.map((item) => {
              const qty = quantities[item.rewardId] || 1;
              const unitCost = (!isVerifiedCoopMember && item.tokenCostForNonMember !== null)
                ? item.tokenCostForNonMember
                : item.tokenCost;
              const totalCost = unitCost * qty;

              const isNonMemberMissingCost = !isVerifiedCoopMember && item.tokenCostForNonMember === null;
              const isBlockedForNonMember = (item.isForMemberOnly && !isVerifiedCoopMember) || isNonMemberMissingCost;
              const canAfford = memberBalance >= totalCost && item.stockQuantity > 0 && !isBlockedForNonMember;

              return (
                <div
                  key={item.rewardId}
                  className="rounded-2xl bg-[#131e36] border border-slate-800 p-6 space-y-5 flex flex-col justify-between hover:border-slate-700 transition"
                >
                  <div className="space-y-3">
                    {item.imageUrl && (
                      <div className="h-44 w-full overflow-hidden rounded-xl bg-slate-900 border border-slate-800 mb-3">
                        <img 
                          src={item.imageUrl} 
                          alt={item.rewardName} 
                          className="h-full w-full object-cover transition hover:scale-105" 
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="rounded-md bg-[#0d1527] text-[#38bdf8] border border-[#38bdf8]/30 px-2.5 py-1 text-[10px] font-bold inline-block">
                        {item.rewardType}
                      </span>
                      {item.isForMemberOnly && (
                        <span className="rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold">
                          Member Only
                        </span>
                      )}
                    </div>
                    <h3 className="text-lg font-extrabold text-white">{item.rewardName}</h3>
                  </div>

                  <div className="space-y-4 border-t border-slate-800/80 pt-4">
                    
                    <div className="grid grid-cols-2 gap-2 bg-[#0d1527] p-3 rounded-xl border border-slate-800">
                      <div>
                        <span className="text-[9px] text-slate-400 font-bold block uppercase">Member Cost</span>
                        <span className="text-lg font-black text-[#ffb703]">{item.tokenCost} <span className="text-[10px] font-normal">pts</span></span>
                      </div>
                      <div className="text-right border-l border-slate-800 pl-2">
                        <span className="text-[9px] text-slate-400 font-bold block uppercase">Non-Member Cost</span>
                        <span className="text-lg font-black text-slate-300">
                          {item.tokenCostForNonMember !== null ? `${item.tokenCostForNonMember} pts` : 'N/A'}
                        </span>
                      </div>
                    </div>

                    {/* QUANTITY SELECTOR WIDGET */}
                    <div className="flex items-center justify-between bg-[#0d1527] px-3.5 py-2.5 rounded-xl border border-slate-800">
                      <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">Quantity (Qty)</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleQuantityChange(item.rewardId, qty - 1, item.stockQuantity)}
                          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs transition"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          min="1"
                          max={item.stockQuantity}
                          value={qty}
                          onChange={(e) => handleQuantityChange(item.rewardId, parseInt(e.target.value) || 1, item.stockQuantity)}
                          className="w-12 text-center bg-[#131e36] border border-slate-700 rounded-lg py-1 text-xs font-bold text-white focus:outline-none focus:border-[#00e699]"
                        />
                        <button
                          type="button"
                          onClick={() => handleQuantityChange(item.rewardId, qty + 1, item.stockQuantity)}
                          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center text-xs transition"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                      <span>Stock: <strong className="text-[#00e699]">{item.stockQuantity} pcs</strong></span>
                      <span>Total: <strong className="text-[#ffb703] font-black">{totalCost.toFixed(2)} pts</strong></span>
                    </div>

                    <button
                      onClick={() => handleRedeem(item)}
                      disabled={!canAfford || isProcessing || item.stockQuantity <= 0}
                      className={`w-full rounded-xl py-3 text-xs font-black shadow transition ${
                        isBlockedForNonMember
                          ? 'bg-rose-950/80 text-rose-300 border border-rose-500/40 cursor-not-allowed'
                          : item.stockQuantity <= 0
                          ? 'bg-rose-950/80 text-rose-400 border border-rose-600/40 cursor-not-allowed'
                          : canAfford
                          ? 'bg-[#00e699] hover:bg-[#00c885] text-[#0d1527]'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {isNonMemberMissingCost && !isVerifiedCoopMember
                        ? '🔒 Non-Member Unavailable'
                        : item.isForMemberOnly && !isVerifiedCoopMember
                        ? '🔒 Member Verification Required'
                        : item.stockQuantity <= 0
                        ? 'Out of Stock'
                        : isProcessing
                        ? 'Generating Voucher...'
                        : canAfford
                        ? `Redeem (${totalCost.toFixed(2)} pts)`
                        : 'Insufficient Points'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      </div>

      {/* MODAL: PRINTABLE / SCANNABLE DIGITAL VOUCHER TICKET WITH QR CODE */}
      {issuedVoucher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#131e36] border border-slate-700 p-6 shadow-2xl space-y-6 text-center relative overflow-hidden">
            
            <div className="space-y-1">
              <span className="rounded-full bg-[#004d33] border border-[#00e699]/40 text-[#00e699] px-3 py-1 text-[10px] font-extrabold inline-block">
                VOUCHER GENERATED
              </span>
              <h3 className="text-xl font-black text-white mt-2">Eco-Store Redemption Voucher</h3>
              <p className="text-xs text-slate-400">Present this ticket or scan the QR code at the partner merchant cashier.</p>
            </div>

            {/* Ticket Box */}
            <div className="bg-white text-slate-900 rounded-2xl p-5 space-y-3 shadow-inner">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">{issuedVoucher.quantity}x {issuedVoucher.rewardName}</p>
              
              <div className="py-2 border-y border-dashed border-slate-300">
                <span className="text-2xl font-black font-mono tracking-widest text-[#0b132b] block">
                  {issuedVoucher.voucherCode}
                </span>
                <span className="text-[10px] text-slate-500 font-mono">Unique Points Reference</span>
              </div>

              {/* Scannable QR Code */}
              <div className="flex justify-center my-2">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(issuedVoucher.voucherCode)}`}
                  alt={`QR Code for ${issuedVoucher.voucherCode}`}
                  className="w-36 h-36 object-contain rounded-lg border border-slate-200 p-1 bg-white shadow-sm"
                />
              </div>

              <div className="flex justify-between text-[11px] font-semibold text-slate-600 pt-1">
                <span>Total Value: {issuedVoucher.tokenCost.toFixed(2)} pts</span>
                <span>Expires: {issuedVoucher.expiresAt}</span>
              </div>
            </div>

            <div className="text-xs text-slate-400 space-y-1">
              <p>Member: <strong className="text-slate-200">{issuedVoucher.memberName}</strong></p>
              <p>Updated Balance: <strong className="text-[#00e699] font-mono">{issuedVoucher.newBalance.toFixed(2)} pts</strong></p>
            </div>

            <button
              onClick={() => setIssuedVoucher(null)}
              className="w-full rounded-xl bg-[#ffb703] hover:bg-[#e0a100] py-3 text-xs font-black text-[#0d1527] shadow transition"
            >
              Done / Close Ticket
            </button>
          </div>
        </div>
      )}
    </main>
  );
}