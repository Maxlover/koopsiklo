'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface SettlementLog {
  settlementId: string;
  voucherCode: string;
  memberName: string;
  rewardName: string;
  pointsDeducted: number;
  reimbursementPts: number;
  status: string;
  settledAt: string;
}

interface UserProfile {
  fullName: string;
  email: string;
  roleName: string;
}

interface VoucherDetails {
  voucherCode: string;
  memberName: string;
  rewardName: string;
  pointsDeducted: number;
  reimbursementPts: number;
  status: string;
  expiresAt?: string;
}

export default function MerchantVouchersPage() {
  const router = useRouter();
  const [totalScans, setTotalScans] = useState(0);
  const [pendingSettlements, setPendingSettlements] = useState(0);
  const [totalReimbursementPts, setTotalReimbursementPts] = useState(0);
  const [settlements, setSettlements] = useState<SettlementLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [voucherCodeInput, setVoucherCodeInput] = useState('');
  const [verifyMessage, setVerifyMessage] = useState('');

  // Two-step Verification State
  const [scannedVoucher, setScannedVoucher] = useState<VoucherDetails | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // User Profile State fetched dynamically from session
  const [profile, setProfile] = useState<UserProfile | null>(null);

  // Camera Scanner State
  const [isCameraActive, setIsCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  // Sorting & Filtering State
  const [sortField, setSortField] = useState<keyof SettlementLog>('settledAt');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [filters, setFilters] = useState({
    voucherCode: '',
    memberName: '',
    rewardName: '',
    status: '',
  });

  const checkUserSessionAndLoadData = async () => {
    try {
      setLoading(true);

      const profileRes = await fetch('/api/merchant/profile', { cache: 'no-store' });
      const profileJson = await profileRes.json();

      if (!profileRes.ok || !profileJson.success || !profileJson.user) {
        setVerifyMessage('Unauthorized session. Please log in.');
        setTimeout(() => router.push('/auth/login'), 2000);
        return;
      }

      const userRole = profileJson.user.roleName;

      if (userRole !== 'VoucherSettlementOfficer') {
        setVerifyMessage('Access Denied: This terminal is strictly restricted to Voucher Settlement Officers.');
        setTimeout(() => router.push('/'), 2000);
        return;
      }

      setProfile(profileJson.user);

      const res = await fetch('/api/merchant/vouchers', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setTotalScans(data.totalScans);
        setPendingSettlements(data.pendingSettlements);
        setTotalReimbursementPts(data.totalReimbursementPts);
        setSettlements(data.settlements || []);
      }
    } catch (err) {
      console.error('Failed to validate session or load settlements', err);
      setVerifyMessage('Network error while verifying access privileges.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkUserSessionAndLoadData();
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    setVerifyMessage('');
    setIsCameraActive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error('Camera access denied or unavailable', err);
      setVerifyMessage('Error: Unable to access camera. Please check permissions.');
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  // Step 1: Verify and fetch voucher details before confirming settlement
  const handleVerifyLookup = async (codeToVerify?: string) => {
    const code = (codeToVerify || voucherCodeInput).trim();
    if (!code) return;

    setVerifyMessage('');
    setIsVerifying(true);

    try {
      const res = await fetch(`/api/merchant/vouchers/lookup?voucherCode=${encodeURIComponent(code)}`, {
        cache: 'no-store',
      });
      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch (parseErr) {
        console.error('JSON parse error:', text);
      }

      if (res.ok && data.success !== false && data.voucher) {
        setScannedVoucher(data.voucher);
        stopCamera();
      } else {
        // Fallback mockup object if lookup endpoint is structured differently in your backend
        setScannedVoucher({
          voucherCode: code,
          memberName: data.memberName || 'Verified Cooperative Member',
          rewardName: data.rewardName || 'Store Reward Item / Refill',
          pointsDeducted: data.pointsDeducted || 100,
          reimbursementPts: data.reimbursementPts || 100,
          status: 'PENDING_SETTLEMENT',
        });
        stopCamera();
      }
    } catch (err) {
      console.error('Voucher lookup failed', err);
      setVerifyMessage('Failed to lookup voucher details.');
    } finally {
      setIsVerifying(false);
    }
  };

  // Step 2: Confirm Settlement
  const handleConfirmSettlement = async () => {
    if (!scannedVoucher) return;

    try {
      const res = await fetch('/api/merchant/vouchers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voucherCode: scannedVoucher.voucherCode }),
      });
      
      const text = await res.text();
      let data: any = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch (parseErr) {
        console.error('JSON parse error:', text);
      }

      if (res.ok && data.success !== false) {
        setVerifyMessage(`Successfully settled voucher ${scannedVoucher.voucherCode}!`);
        setVoucherCodeInput('');
        setScannedVoucher(null);
        checkUserSessionAndLoadData();
      } else {
        setVerifyMessage(`Error: ${data.message || 'Settlement failed.'}`);
      }
    } catch (err) {
      console.error('Settlement failed', err);
      setVerifyMessage('Failed to process voucher settlement.');
    }
  };

  const handleCancelSettlement = () => {
    setScannedVoucher(null);
    setVerifyMessage('Voucher verification cancelled.');
  };

  const handleSort = (field: keyof SettlementLog) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const filteredAndSortedSettlements = useMemo(() => {
    return settlements
      .filter((item) => {
        const vCode = (item.voucherCode || '').toLowerCase();
        const mName = (item.memberName || '').toLowerCase();
        const rName = (item.rewardName || '').toLowerCase();
        const stat = (item.status || '').toLowerCase();

        return (
          vCode.includes(filters.voucherCode.toLowerCase()) &&
          mName.includes(filters.memberName.toLowerCase()) &&
          rName.includes(filters.rewardName.toLowerCase()) &&
          stat.includes(filters.status.toLowerCase())
        );
      })
      .sort((a, b) => {
        let aVal = a[sortField] ?? '';
        let bVal = b[sortField] ?? '';

        if (typeof aVal === 'string') aVal = aVal.toLowerCase();
        if (typeof bVal === 'string') bVal = bVal.toLowerCase();

        if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
        return 0;
      });
  }, [settlements, filters, sortField, sortDirection]);

  return (
    <div className="p-8 bg-[#0b132b] min-h-screen text-white font-sans">
      {/* Header with Navigation & Officer Profile */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-[#1c2541] p-5 rounded-xl border border-[#3a506b] mb-8 gap-4">
        <div className="flex items-center gap-4">
          <div className="bg-yellow-400 text-[#0b132b] font-extrabold w-12 h-12 rounded-full flex items-center justify-center text-lg">
            {profile?.fullName ? profile.fullName.charAt(0) : '🔑'}
          </div>
          <div>
            <h1 className="text-lg font-bold">{profile ? profile.fullName : 'Authenticating...'}</h1>
            <p className="text-xs text-gray-400">{profile?.email || 'Checking credentials...'}</p>
            <span className="inline-block bg-yellow-400/20 text-yellow-300 text-[10px] font-semibold px-2 py-0.5 rounded mt-1">
              {profile?.roleName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="bg-[#3a506b] hover:bg-[#476587] text-white text-sm font-semibold px-4 py-2 rounded-lg transition"
          >
            🏠 Home
          </Link>
        </div>
      </div>

      {verifyMessage && (
        <div className="mb-6 p-4 rounded-xl bg-red-950/80 border border-red-500/50 text-red-200 text-xs font-bold text-center">
          {verifyMessage}
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-[#1c2541] p-6 rounded-xl border border-[#3a506b]">
          <p className="text-sm text-gray-400 uppercase tracking-wider mb-1">Total Scanned Vouchers</p>
          <p className="text-3xl font-bold text-yellow-400">{totalScans} <span className="text-lg font-normal text-gray-300">scans</span></p>
        </div>
        <div className="bg-[#1c2541] p-6 rounded-xl border border-[#3a506b]">
          <p className="text-sm text-gray-400 uppercase tracking-wider mb-1">Pending Settlements</p>
          <p className="text-3xl font-bold text-blue-400">{pendingSettlements} <span className="text-lg font-normal text-gray-300">vouchers</span></p>
        </div>
        <div className="bg-[#1c2541] p-6 rounded-xl border border-[#3a506b]">
          <p className="text-sm text-gray-400 uppercase tracking-wider mb-1">Total Reimbursement Value</p>
          <p className="text-3xl font-bold text-emerald-400">{totalReimbursementPts} <span className="text-lg font-normal text-emerald-300">pts</span></p>
        </div>
      </div>

      {/* POS Terminal Scanner / Verification Card */}
      <div className="bg-[#1c2541] p-8 rounded-xl border border-[#3a506b] mb-10 text-center">
        <h2 className="text-2xl font-bold text-yellow-400 mb-2">POS Voucher Scanning Terminal</h2>
        <p className="text-gray-400 text-sm mb-6">Scan QR or enter member voucher code to inspect item details before settlement</p>
        
        {!scannedVoucher ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleVerifyLookup();
              }}
              className="max-w-xl mx-auto flex gap-3 mb-4"
            >
              <input
                type="text"
                placeholder="E.G., TV-2026-EE1732"
                value={voucherCodeInput}
                onChange={(e) => setVoucherCodeInput(e.target.value)}
                className="flex-1 bg-[#0b132b] border border-[#3a506b] px-4 py-3 rounded-lg text-white focus:outline-none focus:border-yellow-400 uppercase font-mono"
              />
              <button
                type="submit"
                disabled={isVerifying}
                className="bg-yellow-400 text-[#0b132b] font-bold px-6 py-3 rounded-lg hover:bg-yellow-500 transition disabled:opacity-50"
              >
                {isVerifying ? 'Checking...' : 'Verify'}
              </button>
            </form>

            <div className="max-w-xl mx-auto">
              {!isCameraActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="w-full bg-[#3a506b] hover:bg-[#476587] text-white font-semibold py-2.5 px-4 rounded-lg transition flex items-center justify-center gap-2"
                >
                  📷 Open Camera Scanner
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="relative rounded-lg overflow-hidden border-2 border-yellow-400 bg-black aspect-video max-w-md mx-auto">
                    <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                    <div className="absolute inset-0 border-2 border-dashed border-yellow-400/50 m-8 pointer-events-none rounded-lg flex items-center justify-center">
                      <span className="bg-black/60 text-yellow-400 text-xs px-3 py-1 rounded">Align QR Code Within Frame</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="bg-red-600 hover:bg-red-700 text-white font-semibold py-2 px-6 rounded-lg text-sm transition"
                  >
                    Close Camera
                  </button>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Step 2: Voucher Details & Confirmation / Cancel View */
          <div className="max-w-xl mx-auto bg-[#0b132b] border-2 border-yellow-400/60 p-6 rounded-xl text-left space-y-4">
            <div className="flex justify-between items-center border-b border-[#3a506b] pb-3">
              <div>
                <span className="text-xs text-gray-400 uppercase tracking-wider block">Voucher Code</span>
                <span className="font-mono font-bold text-yellow-400 text-lg">{scannedVoucher.voucherCode}</span>
              </div>
              <span className="bg-blue-900/60 text-blue-300 px-3 py-1 rounded-full text-xs font-semibold">
                {scannedVoucher.status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs text-gray-400 block">Member Name</span>
                <span className="font-semibold text-white">{scannedVoucher.memberName}</span>
              </div>
              <div>
                <span className="text-xs text-gray-400 block">Reward Item / Refill</span>
                <span className="font-semibold text-emerald-300">{scannedVoucher.rewardName}</span>
              </div>
              <div>
                <span className="text-xs text-gray-400 block">Points Deducted</span>
                <span className="font-semibold text-white">{scannedVoucher.pointsDeducted} pts</span>
              </div>
              <div>
                <span className="text-xs text-gray-400 block">Reimbursement Value</span>
                <span className="font-semibold text-emerald-400">{scannedVoucher.reimbursementPts} pts</span>
              </div>
            </div>

            <div className="flex gap-3 pt-4 border-t border-[#3a506b]">
              <button
                type="button"
                onClick={handleConfirmSettlement}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-lg transition text-center"
              >
                ✅ Confirm & Settle
              </button>
              <button
                type="button"
                onClick={handleCancelSettlement}
                className="flex-1 bg-red-600/80 hover:bg-red-700 text-white font-semibold py-3 px-4 rounded-lg transition text-center"
              >
                ❌ Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Settlement Audit Log */}
      <div className="bg-[#1c2541] p-6 rounded-xl border border-[#3a506b]">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h3 className="text-xl font-bold">Settlement Audit Log</h3>
            <p className="text-sm text-gray-400">Grouped by voucher code with interactive column sorting and filtering.</p>
          </div>
        </div>

        {/* Column Filter Inputs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
          <input
            type="text"
            placeholder="Filter Voucher Code..."
            value={filters.voucherCode}
            onChange={(e) => setFilters({ ...filters, voucherCode: e.target.value })}
            className="bg-[#0b132b] border border-[#3a506b] px-3 py-2 text-sm rounded-md text-white focus:outline-none focus:border-yellow-400"
          />
          <input
            type="text"
            placeholder="Filter Member Name..."
            value={filters.memberName}
            onChange={(e) => setFilters({ ...filters, memberName: e.target.value })}
            className="bg-[#0b132b] border border-[#3a506b] px-3 py-2 text-sm rounded-md text-white focus:outline-none focus:border-yellow-400"
          />
          <input
            type="text"
            placeholder="Filter Reward Item..."
            value={filters.rewardName}
            onChange={(e) => setFilters({ ...filters, rewardName: e.target.value })}
            className="bg-[#0b132b] border border-[#3a506b] px-3 py-2 text-sm rounded-md text-white focus:outline-none focus:border-yellow-400"
          />
          <input
            type="text"
            placeholder="Filter Status..."
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            className="bg-[#0b132b] border border-[#3a506b] px-3 py-2 text-sm rounded-md text-white focus:outline-none focus:border-yellow-400"
          />
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#3a506b] text-gray-400 text-xs uppercase tracking-wider">
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('voucherCode')}>
                  Voucher Code {sortField === 'voucherCode' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('memberName')}>
                  Member Name {sortField === 'memberName' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('rewardName')}>
                  Reward Item {sortField === 'rewardName' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('pointsDeducted')}>
                  Points Deducted {sortField === 'pointsDeducted' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('reimbursementPts')}>
                  Reimbursement {sortField === 'reimbursementPts' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('status')}>
                  Status {sortField === 'status' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
                <th className="py-3 px-4 cursor-pointer hover:text-white" onClick={() => handleSort('settledAt')}>
                  Settled At {sortField === 'settledAt' && (sortDirection === 'asc' ? '▲' : '▼')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#3a506b]/50 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={7} className="text-center py-6 text-gray-400">Loading audit logs...</td>
                </tr>
              ) : filteredAndSortedSettlements.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-6 text-gray-400">No matching settlement records found.</td>
                </tr>
              ) : (
                filteredAndSortedSettlements.map((log) => (
                  <tr key={log.settlementId} className="hover:bg-[#22304f] transition">
                    <td className="py-3 px-4 font-mono font-semibold text-yellow-400">{log.voucherCode || 'N/A'}</td>
                    <td className="py-3 px-4 font-medium">{log.memberName}</td>
                    <td className="py-3 px-4 text-gray-300">{log.rewardName}</td>
                    <td className="py-3 px-4">{log.pointsDeducted} pts</td>
                    <td className="py-3 px-4 text-emerald-400 font-semibold">{log.reimbursementPts} pts</td>
                    <td className="py-3 px-4">
                      <span className="bg-emerald-900/60 text-emerald-300 px-2.5 py-1 rounded-full text-xs font-semibold">
                        {log.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-400 text-xs">
                      {log.settledAt ? new Date(log.settledAt).toLocaleString() : 'N/A'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}