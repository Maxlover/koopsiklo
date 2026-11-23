'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface AdminProfile {
  fullName: string;
  email: string;
  roleName: string;
}

interface PendingApplicant {
  userId: string;
  memberCode: string;
  fullName: string;
  phoneNumber: string;
  email: string;
  location: string;
  submittedDate: string;
  isMemberOfCoop: boolean;
  isUndergoTraining: boolean;
  isPWD: boolean;
  isActive?: boolean;
  isVerifiedPhoneNumber: boolean;
  isVerifiedCoopMember: boolean;
  isVerifiedUndergoTraining: boolean;
  picture?: string;
}

interface ActiveMember {
  userId: string;
  memberCode: string;
  fullName: string;
  phoneNumber: string;
  email: string;
  location: string;
  kycStatus: string;
  summaryTokenBalance: number;
  isMemberOfCoop: boolean;
  isUndergoTraining: boolean;
  isPWD: boolean;
  isActive: boolean;
  isVerifiedPhoneNumber: boolean;
  isVerifiedCoopMember: boolean;
  isVerifiedUndergoTraining: boolean;
  picture?: string;
}

interface WasteCategory {
  categoryId: string;
  categoryName: string;
  tokenMultiplierPerKg: number;
  status: string;
  createdAt: string;
  updatedAt: string;
}

interface PendingApproval {
  submissionId: string;
  preListingCode: string;
  memberName: string;
  memberCode: string;
  inspectorName: string;
  categoryName: string;
  actualWeightKg: number;
  tokensEarned: number;
  submittedAt: string;
}

type SortField = 'memberCode' | 'fullName' | 'location' | 'submittedDate' | 'summaryTokenBalance' | 'phoneNumber';

export default function Trash2ValueAdminDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'kyc' | 'members' | 'multipliers' | 'mrf-approvals'>('kyc');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Admin Profile State
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  // Column Filters
  const [filterCode, setFilterCode] = useState('');
  const [filterName, setFilterName] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [filterCoop, setFilterCoop] = useState('ALL');
  const [filterTraining, setFilterTraining] = useState('ALL');
  const [filterPwd, setFilterPwd] = useState('ALL');

  // Sorting
  const [sortField, setSortField] = useState<SortField>('memberCode');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const [loading, setLoading] = useState(true);
  const [pendingApplicants, setPendingApplicants] = useState<PendingApplicant[]>([]);
  const [activeMembers, setActiveMembers] = useState<ActiveMember[]>([]);
  const [categories, setCategories] = useState<WasteCategory[]>([]);
  const [pendingMrfApprovals, setPendingMrfApprovals] = useState<PendingApproval[]>([]);
  const [totalIssuedTokens, setTotalIssuedTokens] = useState(0);
  const [fulfilledPosVouchers, setFulfilledPosVouchers] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  // MRF Approval Action State
  const [processingMrfId, setProcessingMrfId] = useState<string | null>(null);
  const [rejectionModalId, setRejectionModalId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Modal State for Adding/Editing Waste Multipliers
  const [isMultiplierModalOpen, setIsMultiplierModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<WasteCategory | null>(null);
  const [categoryName, setCategoryName] = useState('');
  const [tokenMultiplier, setTokenMultiplier] = useState('');
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Modal State for Editing Member Verifications & Account Status
  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<PendingApplicant | ActiveMember | null>(null);
  const [editForm, setEditForm] = useState({
    isActive: true,
    isVerifiedPhoneNumber: false,
    isVerifiedCoopMember: false,
    isVerifiedUndergoTraining: false,
  });

  const checkAuthAndLoadData = async () => {
    try {
      setAuthChecking(true);

      const profileRes = await fetch('/api/admin/profile', { cache: 'no-store' });
      const profileJson = await profileRes.json();

      if (!profileRes.ok || !profileJson.success || !profileJson.user) {
        router.push('/auth/login');
        return;
      }

      if (profileJson.user.roleName !== 'CoopAdmin' && profileJson.user.roleName !== 'Admin') {
        alert('Access Denied: This dashboard is strictly restricted to Cooperative Administrators.');
        router.push('/');
        return;
      }

      setProfile(profileJson.user);
      setAuthChecking(false);

      const [dashRes, mrfRes] = await Promise.all([
        fetch('/api/admin/dashboard', { cache: 'no-store' }),
        fetch('/api/admin/mrf-approvals', { cache: 'no-store' })
      ]);

      const dashJson = await dashRes.json();
      if (dashJson.success) {
        setPendingApplicants(dashJson.pendingApplicants);
        setActiveMembers(dashJson.activeMembers);
        setCategories(dashJson.categories);
        setTotalIssuedTokens(dashJson.totalIssuedTokens);
        setFulfilledPosVouchers(dashJson.fulfilledPosVouchers || 0);
      }

      const mrfJson = await mrfRes.json();
      if (mrfJson.success) {
        setPendingMrfApprovals(mrfJson.submissions || []);
      }
    } catch (err) {
      console.error('Failed to load admin dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuthAndLoadData();
  }, []);

  const handleKycAction = async (userId: string, action: 'APPROVE' | 'REJECT') => {
    setActionError(null);
    try {
      const res = await fetch('/api/admin/dashboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, action }),
      });
      const json = await res.json();
      if (!json.success) {
        setActionError(json.message || 'Failed to update KYC status.');
      } else {
        checkAuthAndLoadData();
      }
    } catch {
      setActionError('Network error while processing KYC action.');
    }
  };

  const handleMrfAction = async (submissionId: string, action: 'APPROVE' | 'REJECT', reason?: string) => {
    setProcessingMrfId(submissionId);
    setActionError(null);

    try {
      const res = await fetch('/api/admin/mrf-approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          action,
          rejectionReason: reason || 'Rejected by Administrator',
        }),
      });

      const json = await res.json();
      if (json.success) {
        setRejectionModalId(null);
        setRejectionReason('');
        checkAuthAndLoadData();
      } else {
        setActionError(json.message || 'Failed to process MRF approval action.');
      }
    } catch {
      setActionError('Network error while processing MRF approval action.');
    } finally {
      setProcessingMrfId(null);
    }
  };

  const handleSaveMultiplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim() || !tokenMultiplier || isNaN(Number(tokenMultiplier))) {
      setModalError('Please enter a valid category name and numeric t2v points multiplier rate.');
      return;
    }

    setModalSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch('/api/admin/dashboard', {
        method: editingCategory ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: editingCategory ? 'UPDATE_MULTIPLIER' : 'ADD_MULTIPLIER',
          categoryId: editingCategory?.categoryId,
          categoryName: categoryName.trim(),
          tokenMultiplierPerKg: parseFloat(tokenMultiplier),
        }),
      });

      const json = await res.json();
      if (json.success) {
        setIsMultiplierModalOpen(false);
        checkAuthAndLoadData();
      } else {
        setModalError(json.message || 'Failed to save waste multiplier.');
      }
    } catch {
      setModalError('Network error while saving waste multiplier.');
    } finally {
      setModalSubmitting(false);
    }
  };

  const openEditUserModal = (user: PendingApplicant | ActiveMember) => {
    setSelectedUser(user);
    setEditForm({
      isActive: user.isActive !== undefined ? Boolean(user.isActive) : true,
      isVerifiedPhoneNumber: Boolean(user.isVerifiedPhoneNumber),
      isVerifiedCoopMember: Boolean(user.isVerifiedCoopMember),
      isVerifiedUndergoTraining: Boolean(user.isVerifiedUndergoTraining),
    });
    setIsEditUserModalOpen(true);
  };

  const handleSaveUserVerifications = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;

    try {
      const res = await fetch('/api/admin/dashboard', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedUser.userId,
          action: 'UPDATE_VERIFICATIONS',
          ...editForm,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setIsEditUserModalOpen(false);
        checkAuthAndLoadData();
      } else {
        setActionError(json.message || 'Failed to update verification flags.');
      }
    } catch {
      setActionError('Network error while updating user verification.');
    }
  };

  const getDynamicVerificationStatus = (user: { isMemberOfCoop: boolean; isUndergoTraining: boolean; isVerifiedPhoneNumber: boolean; isVerifiedCoopMember: boolean; isVerifiedUndergoTraining: boolean }) => {
    const phoneVerified = user.isVerifiedPhoneNumber;
    const coopVerified = !user.isMemberOfCoop || user.isVerifiedCoopMember;
    const trainingVerified = !user.isUndergoTraining || user.isVerifiedUndergoTraining;
    const totalVerified = (user.isVerifiedPhoneNumber ? 1 : 0) + (user.isMemberOfCoop && user.isVerifiedCoopMember ? 1 : 0) + (user.isUndergoTraining && user.isVerifiedUndergoTraining ? 1 : 0);

    if (phoneVerified && coopVerified && trainingVerified) {
      return { label: 'FULLY VERIFIED', color: 'bg-[#004d33] text-[#00e699] border-[#00e699]/40' };
    } else if (totalVerified > 0) {
      return { label: 'PARTIALLY VERIFIED', color: 'bg-amber-950/80 text-amber-300 border-amber-500/40' };
    } else {
      return { label: 'PENDING / UNVERIFIED', color: 'bg-rose-950/80 text-rose-300 border-rose-500/40' };
    }
  };

  const filteredPending = useMemo(() => {
    return pendingApplicants.filter((a) => {
      return searchQuery === '' || 
        a.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.memberCode?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.phoneNumber?.includes(searchQuery);
    });
  }, [pendingApplicants, searchQuery]);

  const filteredMembers = useMemo(() => {
    return activeMembers.filter((m) => {
      return searchQuery === '' || 
        m.fullName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.memberCode?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.phoneNumber?.includes(searchQuery);
    });
  }, [activeMembers, searchQuery]);

  if (authChecking) {
    return (
      <main className="min-h-screen bg-[#0d1527] text-slate-100 flex items-center justify-center font-sans">
        <div className="text-center space-y-3">
          <div className="text-xl font-bold text-[#00e699]">Authenticating Coop Administrator...</div>
          <p className="text-xs text-slate-400">Verifying session privileges against database records.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0d1527] text-slate-100 p-6 sm:p-10 font-sans">
      <div className="mx-auto max-w-7xl space-y-8">
        
        {/* CURRENT USER PROFILE & HEADER BAR */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center bg-[#131e36] p-6 rounded-3xl border border-slate-800 shadow-xl gap-4">
          <div className="flex items-center gap-4">
            <div className="bg-[#00e699] text-[#0d1527] font-black w-12 h-12 rounded-2xl flex items-center justify-center text-lg shadow-inner">
              {profile?.fullName ? profile.fullName.charAt(0) : 'A'}
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-white">{profile?.fullName || 'Cooperative Administrator'}</h1>
              <p className="text-xs text-slate-400">{profile?.email || 'admin@koop-siklo.local'}</p>
              <span className="inline-block bg-[#00e699]/15 text-[#00e699] border border-[#00e699]/30 text-[10px] font-bold px-2 py-0.5 rounded-md mt-1">
                {profile?.roleName || 'CoopAdmin'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-end">
            <div className="flex flex-wrap items-center gap-2 bg-[#0d1527] p-1.5 rounded-xl border border-slate-800">
              <button
                onClick={() => { setActiveTab('kyc'); setSearchQuery(''); }}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === 'kyc' ? 'bg-[#00e699] text-[#0d1527]' : 'text-slate-300 hover:text-white'
                }`}
              >
                KYC Queue ({pendingApplicants.length})
              </button>
              <button
                onClick={() => { setActiveTab('mrf-approvals'); setSearchQuery(''); }}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === 'mrf-approvals' ? 'bg-[#00e699] text-[#0d1527]' : 'text-slate-300 hover:text-white'
                }`}
              >
                MRF Approvals ({pendingMrfApprovals.length})
              </button>
              <button
                onClick={() => { setActiveTab('members'); setSearchQuery(''); }}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === 'members' ? 'bg-[#00e699] text-[#0d1527]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Active Members ({activeMembers.length})
              </button>
              <button
                onClick={() => { setActiveTab('multipliers'); setSearchQuery(''); }}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  activeTab === 'multipliers' ? 'bg-[#00e699] text-[#0d1527]' : 'text-slate-300 hover:text-white'
                }`}
              >
                Waste Multipliers
              </button>
            </div>

            <Link
              href="/"
              className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 border border-slate-700 transition"
            >
              🏠 Home
            </Link>
          </div>
        </div>

        {/* Metric Cards Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
          <div className="rounded-xl bg-[#131e36] p-5 border border-slate-800/80 shadow-md">
            <p className="text-xs font-semibold text-slate-400">Pending KYC Applicants</p>
            <p className="text-3xl font-extrabold text-amber-400 mt-2">{pendingApplicants.length}</p>
          </div>
          <div className="rounded-xl bg-[#131e36] p-5 border border-slate-800/80 shadow-md">
            <p className="text-xs font-semibold text-slate-400">Pending MRF Approvals</p>
            <p className="text-3xl font-extrabold text-cyan-400 mt-2">{pendingMrfApprovals.length}</p>
          </div>
          <div className="rounded-xl bg-[#131e36] p-5 border border-slate-800/80 shadow-md">
            <p className="text-xs font-semibold text-slate-400">Verified Active Members</p>
            <p className="text-3xl font-extrabold text-[#00e699] mt-2">{activeMembers.length}</p>
          </div>
          <div className="rounded-xl bg-[#131e36] p-5 border border-slate-800/80 shadow-md">
            <p className="text-xs font-semibold text-slate-400">Total Issued T2V Points</p>
            <p className="text-3xl font-extrabold text-blue-400 mt-2">{totalIssuedTokens} pts</p>
          </div>
          <div className="rounded-xl bg-[#131e36] p-5 border border-slate-800/80 shadow-md">
            <p className="text-xs font-semibold text-slate-400">Fulfilled POS Vouchers</p>
            <p className="text-3xl font-extrabold text-purple-400 mt-2">{fulfilledPosVouchers}</p>
          </div>
        </div>

        {actionError && (
          <div className="bg-rose-900/40 border border-rose-500/50 text-rose-200 px-4 py-3 rounded-xl text-xs">
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="py-20 text-center text-slate-400 text-sm">Loading database records...</div>
        ) : (
          <>
            {/* TAB 1: KYC Queue */}
            {activeTab === 'kyc' && (
              <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-xl font-bold text-slate-100">Pending KYC Registrations Queue</h2>
                  <input
                    type="text"
                    placeholder="Global search..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full sm:w-72 rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00e699]"
                  />
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                        <th className="py-3 px-4">Picture</th>
                        <th className="py-3 px-4">Member Code</th>
                        <th className="py-3 px-4">Full Name</th>
                        <th className="py-3 px-4">Contact Details</th>
                        <th className="py-3 px-4">Location</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Verifications</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50 text-slate-200">
                      {filteredPending.map((item) => {
                        const statusBadge = getDynamicVerificationStatus(item);
                        return (
                          <tr key={item.userId} className="hover:bg-slate-800/30 transition">
                            <td className="py-3.5 px-4">
                              {item.picture ? (
                                <img src={item.picture} alt={item.fullName} className="w-10 h-10 rounded-full object-cover border border-slate-700 shadow" />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-[#004d33] text-[#00e699] flex items-center justify-center font-bold border border-[#00e699]/40">
                                  {item.fullName ? item.fullName.charAt(0) : 'U'}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold text-amber-400">{item.memberCode}</td>
                            <td className="py-3.5 px-4 font-bold text-white">{item.fullName}</td>
                            <td className="py-3.5 px-4">
                              <div>{item.phoneNumber}</div>
                              <div className="text-[11px] text-slate-400">{item.email}</div>
                            </td>
                            <td className="py-3.5 px-4 text-slate-300">{item.location}</td>
                            <td className="py-3.5 px-4">
                              <span className={`inline-block rounded-md border px-2.5 py-0.5 text-[10px] font-bold ${statusBadge.color}`}>
                                {statusBadge.label}
                              </span>
                            </td>
                            <td className="py-3.5 px-4">
                              <button
                                onClick={() => openEditUserModal(item)}
                                className="text-[10px] text-[#00e699] hover:underline font-bold"
                              >
                                ⚙️ Edit Verifications
                              </button>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex gap-2">
                                <button
                                  onClick={() => handleKycAction(item.userId, 'APPROVE')}
                                  className="rounded-lg bg-[#00a86b] hover:bg-[#00c880] px-3.5 py-1.5 text-xs font-bold text-white shadow transition"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => handleKycAction(item.userId, 'REJECT')}
                                  className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3.5 py-1.5 text-xs font-bold text-white shadow transition"
                                >
                                  Reject
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 2: MRF Approvals (Gate B) */}
            {activeTab === 'mrf-approvals' && (
              <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100">MRF Submission Approvals & T2V Points Release (Gate B)</h2>
                    <p className="text-xs text-slate-400 mt-1">Review scale-verified waste drop-offs before authorizing member t2v points credits.</p>
                  </div>
                </div>

                {pendingMrfApprovals.length === 0 ? (
                  <div className="py-16 text-center text-slate-500 text-xs italic">No pending MRF submissions awaiting approval. All inspections cleared.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead>
                        <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                          <th className="pb-3 px-3">Code / Member</th>
                          <th className="pb-3 px-3">Category</th>
                          <th className="pb-3 px-3 text-right">Actual Weight</th>
                          <th className="pb-3 px-3 text-right">Points Yield</th>
                          <th className="pb-3 px-3">Inspector</th>
                          <th className="pb-3 px-3 text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {pendingMrfApprovals.map((sub) => (
                          <tr key={sub.submissionId} className="hover:bg-[#182645]/50 transition">
                            <td className="py-4 px-3">
                              <div className="font-bold text-amber-400">{sub.preListingCode}</div>
                              <div className="text-slate-300 text-[11px] mt-0.5">{sub.memberName} ({sub.memberCode})</div>
                            </td>
                            <td className="py-4 px-3 text-slate-200">{sub.categoryName}</td>
                            <td className="py-4 px-3 text-right font-bold text-white">{Number(sub.actualWeightKg).toFixed(2)} kg</td>
                            <td className="py-4 px-3 text-right font-bold text-[#00e699]">+{Number(sub.tokensEarned).toFixed(2)} pts</td>
                            <td className="py-4 px-3 text-slate-400 text-[11px]">{sub.inspectorName}</td>
                            <td className="py-4 px-3 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  disabled={processingMrfId === sub.submissionId}
                                  onClick={() => handleMrfAction(sub.submissionId, 'APPROVE')}
                                  className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-3.5 py-1.5 text-[11px] font-black text-[#0d1527] shadow transition disabled:opacity-50"
                                >
                                  {processingMrfId === sub.submissionId ? '...' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  disabled={processingMrfId === sub.submissionId}
                                  onClick={() => setRejectionModalId(sub.submissionId)}
                                  className="rounded-xl bg-rose-950 hover:bg-rose-900 border border-rose-600/50 px-3 py-1.5 text-[11px] font-bold text-rose-300 transition disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Active Members */}
            {activeTab === 'members' && (
              <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <h2 className="text-xl font-bold text-slate-100">Verified Active Members Directory</h2>
                  <input
                    type="text"
                    placeholder="Search members..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full sm:w-72 rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00e699]"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                        <th className="py-3 px-4">Member Code</th>
                        <th className="py-3 px-4">Full Name</th>
                        <th className="py-3 px-4">Location</th>
                        <th className="py-3 px-4">Account Status</th>
                        <th className="py-3 px-4">Verification Badges</th>
                        <th className="py-3 px-4 text-right">T2V Points Balance</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50 text-slate-200">
                      {filteredMembers.map((member) => (
                        <tr key={member.userId} className="hover:bg-slate-800/30 transition">
                          <td className="py-3.5 px-4 font-mono font-bold text-[#00e699]">{member.memberCode}</td>
                          <td className="py-3.5 px-4 font-bold text-white">{member.fullName}</td>
                          <td className="py-3.5 px-4 text-slate-300">{member.location}</td>
                          <td className="py-3.5 px-4">
                            <span className={`inline-block rounded-md border px-2.5 py-0.5 text-[10px] font-bold ${
                              member.isActive !== false 
                                ? 'bg-[#004d33] text-[#00e699] border-[#00e699]/40' 
                                : 'bg-rose-950/80 text-rose-300 border-rose-500/40'
                            }`}>
                              {member.isActive !== false ? 'ACTIVE' : 'INACTIVE'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap gap-1">
                              {member.isVerifiedCoopMember && (
                                <span className="rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30 px-1.5 py-0.5 text-[9px] font-bold">
                                  Coop Member
                                </span>
                              )}
                              {member.isVerifiedUndergoTraining && (
                                <span className="rounded bg-purple-950 text-purple-300 border border-purple-500/30 px-1.5 py-0.5 text-[9px] font-bold">
                                  Trained
                                </span>
                              )}
                              {!member.isVerifiedCoopMember && !member.isVerifiedUndergoTraining && (
                                <span className="text-[10px] text-slate-500 italic">Standard</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right font-bold text-[#00e699] font-mono text-sm">
                            {member.summaryTokenBalance} pts
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => openEditUserModal(member)}
                              className="rounded-lg bg-[#182645] hover:bg-[#203158] border border-slate-700 px-3 py-1.5 text-xs font-bold text-[#00e699] transition"
                            >
                              ⚙️ Edit Status & Verifications
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: Waste Multipliers */}
            {activeTab === 'multipliers' && (
              <div className="rounded-2xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-xl font-bold text-slate-100">Recyclable Waste Pricing Configuration</h2>
                  <button
                    onClick={() => { setEditingCategory(null); setCategoryName(''); setTokenMultiplier(''); setModalError(null); setIsMultiplierModalOpen(true); }}
                    className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-4 py-2.5 text-xs font-black text-[#0d1527]"
                  >
                    + Add Waste Multiplier
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {categories.map((cat) => (
                    <div key={cat.categoryId} className="rounded-2xl bg-[#0d1527] border border-slate-800 p-6 space-y-5">
                      <h3 className="text-lg font-bold text-white">{cat.categoryName}</h3>
                      <p className="text-3xl font-extrabold text-[#00e699] font-mono">{cat.tokenMultiplierPerKg} pts/kg</p>
                      <button
                        onClick={() => { setEditingCategory(cat); setCategoryName(cat.categoryName); setTokenMultiplier(cat.tokenMultiplierPerKg.toString()); setModalError(null); setIsMultiplierModalOpen(true); }}
                        className="w-full rounded-xl bg-[#182645] hover:bg-[#203158] py-2.5 text-xs font-bold text-slate-200"
                      >
                        Edit Rate & Name
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* REJECTION MODAL FOR MRF SUBMISSIONS */}
      {rejectionModalId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#131e36] border border-slate-700 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">Reject MRF Inspection Submission</h3>
            <p className="text-xs text-slate-400">Please provide a remark or reason for rejecting this physical waste inspection record.</p>

            <div className="space-y-3">
              <textarea
                rows={3}
                placeholder="e.g., Contaminated items detected during review..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full rounded-xl bg-[#0d1527] border border-slate-700 p-3 text-xs text-white focus:outline-none focus:border-rose-500 font-sans"
              />

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => { setRejectionModalId(null); setRejectionReason(''); }}
                  className="flex-1 rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-bold text-slate-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={processingMrfId === rejectionModalId}
                  onClick={() => handleMrfAction(rejectionModalId, 'REJECT', rejectionReason)}
                  className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-black text-white transition disabled:opacity-50"
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT WASTE MULTIPLIER */}
      {isMultiplierModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#131e36] border border-slate-700 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-[#00e699]">
                {editingCategory ? '✏️ Edit Waste Multiplier' : '➕ Add Waste Multiplier'}
              </h3>
              <button
                onClick={() => setIsMultiplierModalOpen(false)}
                className="text-slate-400 hover:text-white text-base font-bold"
              >
                ✕
              </button>
            </div>

            {modalError && (
              <div className="p-3 rounded-xl border border-rose-500/50 bg-rose-950/80 text-rose-300 text-xs font-bold">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveMultiplier} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-2">Category Name</label>
                <input
                  type="text"
                  placeholder="e.g. Metals/Aluminum, Plastics/PET"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-white focus:outline-none focus:border-[#00e699]"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-2">Multiplier Per Kg (pts/kg)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="e.g. 5.00"
                  value={tokenMultiplier}
                  onChange={(e) => setTokenMultiplier(e.target.value)}
                  className="w-full rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-3 text-white font-mono text-base focus:outline-none focus:border-[#00e699]"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsMultiplierModalOpen(false)}
                  className="rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-2.5 font-bold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-2.5 font-extrabold text-[#0d1527] shadow disabled:opacity-50"
                >
                  {modalSubmitting ? 'Saving...' : editingCategory ? 'Update Rate' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT MEMBER VERIFICATIONS & ACCOUNT STATUS */}
      {isEditUserModalOpen && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#131e36] border border-slate-700 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-[#00e699]">
                ⚙️ Update Status & Verifications: {selectedUser.fullName}
              </h3>
              <button
                onClick={() => setIsEditUserModalOpen(false)}
                className="text-slate-400 hover:text-white text-base font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveUserVerifications} className="space-y-4 text-xs">
              <div className="space-y-3 bg-[#0d1527] p-4 rounded-2xl border border-slate-800">
                <label className="flex items-center gap-3 cursor-pointer pb-2.5 border-b border-slate-800">
                  <input
                    type="checkbox"
                    checked={editForm.isActive}
                    onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                    className="w-4 h-4 accent-[#00e699] rounded"
                  />
                  <span className="text-[#00e699] font-bold">Active Account Status (IsActive)</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isVerifiedPhoneNumber}
                    onChange={(e) => setEditForm({ ...editForm, isVerifiedPhoneNumber: e.target.checked })}
                    className="w-4 h-4 accent-[#00e699] rounded"
                  />
                  <span className="text-slate-200 font-semibold">Verify Phone Number</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isVerifiedCoopMember}
                    onChange={(e) => setEditForm({ ...editForm, isVerifiedCoopMember: e.target.checked })}
                    className="w-4 h-4 accent-[#00e699] rounded"
                  />
                  <span className="text-slate-200 font-semibold">Verify Coop Membership Status (IsVerifiedCoopMember)</span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isVerifiedUndergoTraining}
                    onChange={(e) => setEditForm({ ...editForm, isVerifiedUndergoTraining: e.target.checked })}
                    className="w-4 h-4 accent-[#00e699] rounded"
                  />
                  <span className="text-slate-200 font-semibold">Verify Completed Environmental Training (IsVerifiedUndergoTraining)</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsEditUserModalOpen(false)}
                  className="rounded-xl bg-[#0d1527] border border-slate-700 px-4 py-2.5 font-bold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-2.5 font-extrabold text-[#0d1527] shadow"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}