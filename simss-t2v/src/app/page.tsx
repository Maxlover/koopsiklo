'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface UserSessionProfile {
  userId: string;
  memberCode: string;
  lastName?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  roleName: string;
  status?: string | null;
  isVerified?: boolean | null;
  picture?: string | null;
  hasPin?: boolean;
  hasPassword?: boolean;
}

export default function HomeLandingPage() {
  const router = useRouter();

  // User Session & Profile State
  const [user, setUser] = useState<UserSessionProfile | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);

  // Logo Fallback State
  const [headerLogoError, setHeaderLogoError] = useState(false);
  const [heroLogoError, setHeroLogoError] = useState(false);

  // Profile Dropdown & Modal States
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<'none' | 'profile' | 'picture' | 'pin' | 'password'>('none');

  // Form Inputs & Status Messages
  const [lastNameInput, setLastNameInput] = useState('');
  const [firstNameInput, setFirstNameInput] = useState('');
  const [middleNameInput, setMiddleNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [phoneNumberInput, setPhoneNumberInput] = useState('');
  const [pictureInput, setPictureInput] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [modalMessage, setModalMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);

  const isPendingStatus = String(user?.status ?? '').trim().toLowerCase() === 'pending';
  const isVerifiedUser = Boolean(user?.isVerified);
  const canEditProfile = !isVerifiedUser || isPendingStatus;

  // Strong password validation checks
  const hasMinLength = passwordInput.length >= 6;
  const hasUpper = /[A-Z]/.test(passwordInput);
  const hasLower = /[a-z]/.test(passwordInput);
  const hasNumber = /\d/.test(passwordInput);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(passwordInput);
  const isPasswordValid = hasMinLength && hasUpper && hasLower && hasNumber && hasSpecial;

  // Check user session on mount
  const checkSession = async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json.success && json.user) {
        setUser(json.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoadingSession(false);
    }
  };

  useEffect(() => {
    checkSession();
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const openProfileModal = () => {
    setIsMenuOpen(false);
    setModalMessage(null);
    setLastNameInput(user?.lastName ?? '');
    setFirstNameInput(user?.firstName ?? '');
    setMiddleNameInput(user?.middleName ?? '');
    setEmailInput(user?.email ?? '');
    setPhoneNumberInput(user?.phoneNumber ?? '');
    setActiveModal('profile');
  };

  const resetModalState = () => {
    setActiveModal('none');
    setModalMessage(null);
    setShowPassword(false);
    setPictureInput('');
    setCurrentPinInput('');
    setPinInput('');
    setCurrentPasswordInput('');
    setPasswordInput('');
  };

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setIsMenuOpen(false);
    router.refresh();
  };

  const handlePictureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setModalMessage({ type: 'error', text: 'Image size exceeds 3MB limit.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPictureInput(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const handleUpdateProfile = async (field: 'profile' | 'picture' | 'pin' | 'password') => {
    if (field === 'profile') {
      if (!canEditProfile) {
        setModalMessage({ type: 'error', text: 'Profile details can no longer be edited once verified.' });
        return;
      }
      if (!lastNameInput.trim() || !firstNameInput.trim()) {
        setModalMessage({ type: 'error', text: 'Last name and first name are required.' });
        return;
      }
    }
    if (field === 'password' && !isPasswordValid) {
      setModalMessage({ type: 'error', text: 'Please fulfill all password requirements.' });
      return;
    }

    setSubmitting(true);
    setModalMessage(null);

    const payload: Record<string, any> = {};
    if (field === 'profile') {
      payload.profile = {
        lastName: lastNameInput.trim(),
        firstName: firstNameInput.trim(),
        middleName: middleNameInput.trim() || null,
        email: emailInput.trim() || null,
        phoneNumber: phoneNumberInput.trim() || null,
      };
    }
    if (field === 'picture') payload.picture = pictureInput;
    if (field === 'pin') {
      payload.pin = pinInput;
      if (user?.hasPin) {
        payload.currentPin = currentPinInput;
      }
    }
    if (field === 'password') {
      payload.password = passwordInput;
      if (user?.hasPassword) {
        payload.currentPassword = currentPasswordInput;
      }
    }

    try {
      const res = await fetch('/api/user/profile-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setModalMessage({ type: 'success', text: json.message || `${field.toUpperCase()} saved successfully!` });
        setTimeout(() => {
          resetModalState();
          checkSession();
        }, 1200);
      } else {
        setModalMessage({ type: 'error', text: json.message || 'Update failed.' });
      }
    } catch {
      setModalMessage({ type: 'error', text: 'Network error updating profile.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0b1329] text-slate-100 font-sans flex flex-col justify-between selection:bg-[#00e699] selection:text-[#0d1527]">
      
      {/* Header Navigation */}
      <header className="border-b border-slate-800/80 bg-[#121c38]/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          
          <div className="flex items-center gap-4">
            {!headerLogoError ? (
              <img 
                src="/koopsiklo.jpeg" 
                alt="Koop-Siklo Logo" 
                onError={() => setHeaderLogoError(true)}
                className="h-12 w-auto object-contain rounded-xl shadow-lg border border-slate-700/50 bg-[#0d1527] p-1"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#00e699] to-teal-500 flex items-center justify-center font-black text-[#0d1527] text-lg shadow-lg">
                KS
              </div>
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight leading-none">
                KOOP-<span className="text-[#00e699]">SIKLO</span>
              </h1>
              <p className="text-[10px] text-slate-400 uppercase tracking-widest mt-1 font-semibold">
                Cooperative Settlement Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {loadingSession ? (
              <div className="h-10 w-24 bg-slate-800 animate-pulse rounded-xl"></div>
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className="flex items-center gap-2 p-1 rounded-full hover:ring-2 hover:ring-[#00e699]/50 transition"
                >
                  {user.picture ? (
                    <img
                      src={user.picture}
                      alt={user.fullName}
                      className="w-11 h-11 rounded-full object-cover border border-[#00e699]/60 shadow"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[#00e699] text-[#0b1329] font-black flex items-center justify-center text-lg shadow">
                      {user.fullName ? user.fullName.charAt(0).toUpperCase() : 'U'}
                    </div>
                  )}
                </button>

                {/* Google-Style Card Dropdown */}
                {isMenuOpen && (
                  <div className="absolute right-0 mt-3 w-88 rounded-3xl bg-[#0e162d] border border-slate-700/80 shadow-2xl p-4 z-50 space-y-3">
                    
                    {/* Header Avatar & Identity Card */}
                    <div className="flex items-center gap-3 bg-[#131e38] p-3.5 rounded-2xl border border-slate-800/80">
                      <div className="relative cursor-pointer" onClick={() => { setIsMenuOpen(false); setModalMessage(null); setActiveModal('picture'); }}>
                        {user.picture ? (
                          <img
                            src={user.picture}
                            alt={user.fullName}
                            className="w-14 h-14 rounded-full object-cover border border-[#00e699]"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-[#00e699] text-[#0b1329] font-black flex items-center justify-center text-xl">
                            {user.fullName ? user.fullName.charAt(0).toUpperCase() : 'U'}
                          </div>
                        )}
                        <span className="absolute bottom-0 right-0 bg-[#00e699] text-[#0b1329] rounded-full p-1 text-[10px] font-bold shadow">
                          ✏️
                        </span>
                      </div>

                      <div className="overflow-hidden">
                        <h4 className="text-sm font-bold text-white truncate">{user.fullName}</h4>
                        <p className="text-xs text-slate-400 truncate">{user.email || user.memberCode}</p>
                        <span className="inline-block bg-[#004d33] text-[#00e699] border border-[#00e699]/40 text-[9px] font-bold px-2 py-0.5 rounded-md mt-1 uppercase">
                          {user.roleName}
                        </span>
                      </div>
                    </div>

                    {/* Menu Options */}
                    <div className="space-y-1.5 text-xs font-semibold">
                      <button
                        onClick={openProfileModal}
                        className="w-full text-left px-4 py-3 rounded-xl bg-[#131e38]/70 hover:bg-[#162544] text-slate-200 transition flex items-center justify-between border border-slate-800"
                      >
                        <span className="flex items-center gap-2.5">📝 Edit Profile Info</span>
                        <span className={`font-bold ${canEditProfile ? 'text-[#00e699]' : 'text-slate-400'}`}>
                          {canEditProfile ? 'Edit →' : 'Locked'}
                        </span>
                      </button>

                      <button
                        onClick={() => { setIsMenuOpen(false); setModalMessage(null); setActiveModal('picture'); }}
                        className="w-full text-left px-4 py-3 rounded-xl bg-[#131e38]/70 hover:bg-[#162544] text-slate-200 transition flex items-center justify-between border border-slate-800"
                      >
                        <span className="flex items-center gap-2.5">📷 Update Profile Picture</span>
                        <span className="text-slate-400 font-bold">→</span>
                      </button>

                      <button
                        onClick={() => { setIsMenuOpen(false); setModalMessage(null); setActiveModal('pin'); }}
                        className="w-full text-left px-4 py-3 rounded-xl bg-[#131e38]/70 hover:bg-[#162544] text-slate-200 transition flex items-center justify-between border border-slate-800"
                      >
                        <span className="flex items-center gap-2.5">🔢 PIN Login</span>
                        <span className="text-[#00e699] font-bold">Edit →</span>
                      </button>

                      <button
                        onClick={() => { setIsMenuOpen(false); setModalMessage(null); setActiveModal('password'); }}
                        className="w-full text-left px-4 py-3 rounded-xl bg-[#131e38]/70 hover:bg-[#162544] text-slate-200 transition flex items-center justify-between border border-slate-800"
                      >
                        <span className="flex items-center gap-2.5">🔐 Password Login</span>
                        <span className="text-[#00e699] font-bold">Edit →</span>
                      </button>
                    </div>

                    {/* Sign Out Button */}
                    <div className="pt-1 border-t border-slate-800">
                      <button
                        onClick={handleSignOut}
                        className="w-full rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-600/50 py-3 text-xs font-bold text-rose-300 transition flex items-center justify-center gap-2 shadow"
                      >
                        <span>🚪</span> Sign Out
                      </button>
                    </div>

                  </div>
                )}
              </div>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-3 text-xs font-black text-[#0d1527] transition shadow-lg shadow-[#00e699]/15 flex items-center gap-2"
                >
                  <span>🔑</span> Sign In
                </Link>
                <Link
                  href="/member/register"
                  className="rounded-xl bg-amber-500/20 hover:bg-amber-500/30 px-5 py-3 text-xs font-bold text-amber-300 border border-amber-500/40 transition"
                >
                  + Member Signup
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="max-w-7xl mx-auto px-6 py-12 md:py-20 flex-1 flex flex-col justify-center">
        <div className="text-center max-w-4xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-3 bg-[#004d33] border-2 border-[#00e699]/60 text-[#00e699] px-6 py-2.5 rounded-2xl text-sm sm:text-base font-extrabold uppercase tracking-wider shadow-xl shadow-[#00e699]/15">
            <span className="w-3 h-3 rounded-full bg-[#00e699] animate-pulse"></span>
            Happy Homes Housing Cooperative (HHHC)
          </div>

          <div className="flex justify-center pt-2 pb-2">
            <div className="p-4 bg-[#121c38]/90 border-2 border-[#00e699]/40 rounded-3xl shadow-2xl shadow-[#00e699]/10 inline-block backdrop-blur-md">
              {!heroLogoError ? (
                <img 
                  src="/koopsiklo.jpeg" 
                  alt="Koop-Siklo Hero Logo" 
                  onError={() => setHeroLogoError(true)}
                  className="h-28 sm:h-36 w-auto object-contain rounded-2xl"
                />
              ) : (
                <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl bg-gradient-to-tr from-[#00e699] to-teal-500 flex items-center justify-center font-black text-[#0d1527] text-4xl shadow-lg">
                  KS
                </div>
              )}
            </div>
          </div>

          <h2 className="text-4xl sm:text-6xl font-black text-white tracking-tight leading-tight">
            Turn Recyclable Waste into <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#00e699] to-teal-300">Cooperative Rewards</span>
          </h2>

          <p className="text-slate-300 text-base sm:text-lg leading-relaxed max-w-3xl mx-auto font-medium">
            A closed-loop, zero-cash environmental settlement platform. Weigh your recyclable materials at community recovery points, earn cooperative token credits, and redeem them for store goods and utility vouchers.
          </p>

          <div className="pt-4 flex flex-wrap justify-center gap-4">
            {user ? (
              <Link
                href="/member/portal"
                className="px-8 py-4 bg-[#00e699] hover:bg-[#00c885] text-[#0d1527] font-black text-base rounded-2xl transition shadow-xl shadow-[#00e699]/20 flex items-center gap-2"
              >
                Go to My Member Portal <span>→</span>
              </Link>
            ) : (
              <Link
                href="/auth/login"
                className="px-8 py-4 bg-[#00e699] hover:bg-[#00c885] text-[#0d1527] font-black text-base rounded-2xl transition shadow-xl shadow-[#00e699]/20 flex items-center gap-2"
              >
                Sign In to Platform <span>→</span>
              </Link>
            )}
          </div>
        </div>

        {/* System Portal Cards Grid */}
        <div className="mt-20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <Link href="/member/portal" className="bg-[#121c38] border border-slate-800 p-6 sm:p-8 rounded-3xl hover:border-[#00e699]/50 transition group shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-[#004d33] text-[#00e699] flex items-center justify-center font-bold text-lg mb-4 border border-[#00e699]/40">👤</div>
            <h3 className="font-bold text-white text-lg group-hover:text-[#00e699] transition">Member Portal</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">Access your digital QR ID card, live token balance, transaction ledger, and active waste pre-listings.</p>
            <span className="text-xs font-mono text-[#00e699] mt-4 block font-bold">/member/portal →</span>
          </Link>

          <Link href="/inspector/scanner" className="bg-[#121c38] border border-slate-800 p-6 sm:p-8 rounded-3xl hover:border-amber-500/50 transition group shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-950/80 text-amber-400 flex items-center justify-center font-bold text-lg mb-4 border border-amber-800/40">⚖️</div>
            <h3 className="font-bold text-white text-lg group-hover:text-amber-400 transition">MRF Inspector</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">Scan pre-listing QR codes, verify weight entries on scales, inspect quality, and issue token earnings.</p>
            <span className="text-xs font-mono text-amber-400 mt-4 block font-bold">/inspector/scanner →</span>
          </Link>

          <Link href="/merchant/inventory" className="bg-[#121c38] border border-slate-800 p-6 sm:p-8 rounded-3xl hover:border-purple-500/50 transition group shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-purple-950/80 text-purple-400 flex items-center justify-center font-bold text-lg mb-4 border border-purple-800/40">🏷️</div>
            <h3 className="font-bold text-white text-lg group-hover:text-purple-400 transition">Eco-Store Merchant Inventory</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">Manage inventory stock, configure redeemable non-cash goods, and monitor partner reimbursement logs.</p>
            <span className="text-xs font-mono text-purple-400 mt-4 block font-bold">/merchant/inventory →</span>
          </Link>

          <Link href="/merchant/vouchers" className="bg-[#121c38] border border-slate-800 p-6 sm:p-8 rounded-3xl hover:border-[#ffb703]/50 transition group shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-[#ffb703]/20 text-[#ffb703] flex items-center justify-center font-bold text-lg mb-4 border border-[#ffb703]/40">🏪</div>
            <h3 className="font-bold text-white text-lg group-hover:text-[#ffb703] transition">Merchant POS Terminal</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">Verify customer voucher tickets, view item redemption details, and execute instant point-of-sale settlement.</p>
            <span className="text-xs font-mono text-[#ffb703] mt-4 block font-bold">/merchant/vouchers →</span>
          </Link>

          <Link href="/admin/dashboard" className="bg-[#121c38] border border-slate-800 p-6 sm:p-8 rounded-3xl hover:border-blue-500/50 transition group shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-blue-950/80 text-blue-400 flex items-center justify-center font-bold text-lg mb-4 border border-blue-800/40">🛡️</div>
            <h3 className="font-bold text-white text-lg group-hover:text-blue-400 transition">Admin Command Center</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">Review ecosystem metrics, circulating token volumes, recent member redemptions, and voucher lifecycles.</p>
            <span className="text-xs font-mono text-blue-400 mt-4 block font-bold">/admin/dashboard →</span>
          </Link>

          <Link href="/logistics" className="bg-[#121c38] border border-slate-800 p-6 sm:p-8 rounded-3xl hover:border-cyan-500/50 transition group shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-cyan-950/80 text-cyan-400 flex items-center justify-center font-bold text-lg mb-4 border border-cyan-800/40">🚚</div>
            <h3 className="font-bold text-white text-lg group-hover:text-cyan-400 transition">Bulk Off-Taker Hub</h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">Track warehouse inventory accumulation and log commercial B2B sales to off-taker recycling partners.</p>
            <span className="text-xs font-mono text-cyan-400 mt-4 block font-bold">/logistics →</span>
          </Link>
        </div>
      </main>

      {/* MODALS */}
      {activeModal !== 'none' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#121c38] border border-slate-700 p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-extrabold text-[#00e699]">
                {activeModal === 'profile' && '📝 Edit Profile Information'}
                {activeModal === 'picture' && '📷 Update Profile Picture'}
                {activeModal === 'pin' && (user?.hasPin ? '🔢 Change 4-Digit PIN' : '🔢 Create 4-Digit PIN')}
                {activeModal === 'password' && (user?.hasPassword ? '🔐 Update Password' : '🔐 Create Password')}
              </h3>
              <button
                onClick={resetModalState}
                className="text-slate-400 hover:text-white text-base font-bold"
              >
                ✕
              </button>
            </div>

            {modalMessage && (
              <div
                className={`p-3 rounded-xl border text-xs font-bold ${
                  modalMessage.type === 'success'
                    ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]'
                    : 'bg-rose-950/80 border-rose-600/50 text-rose-300'
                }`}
              >
                {modalMessage.text}
              </div>
            )}

            {/* Modal Form: Profile Info */}
            {activeModal === 'profile' && (
              <div className="space-y-4 text-xs">
                {!canEditProfile && (
                  <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 font-semibold">
                    Your account is verified and not pending, so profile details are read-only.
                  </div>
                )}

                <div>
                  <label className="block text-slate-400 font-semibold mb-1.5">Member Code</label>
                  <input
                    type="text"
                    value={user?.memberCode ?? ''}
                    disabled
                    className="w-full rounded-xl bg-[#090f20] border border-slate-800 px-4 py-2.5 text-slate-400 font-mono cursor-not-allowed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">Last Name *</label>
                    <input
                      type="text"
                      maxLength={100}
                      disabled={!canEditProfile}
                      placeholder="e.g. Dela Cruz"
                      value={lastNameInput}
                      onChange={(e) => setLastNameInput(e.target.value)}
                      className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2.5 text-white focus:outline-none focus:border-[#00e699] disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">First Name *</label>
                    <input
                      type="text"
                      maxLength={100}
                      disabled={!canEditProfile}
                      placeholder="e.g. Juan"
                      value={firstNameInput}
                      onChange={(e) => setFirstNameInput(e.target.value)}
                      className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2.5 text-white focus:outline-none focus:border-[#00e699] disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1.5">Middle Name (Optional)</label>
                  <input
                    type="text"
                    maxLength={100}
                    disabled={!canEditProfile}
                    placeholder="e.g. Santos"
                    value={middleNameInput}
                    onChange={(e) => setMiddleNameInput(e.target.value)}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2.5 text-white focus:outline-none focus:border-[#00e699] disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">Email Address</label>
                    <input
                      type="email"
                      maxLength={100}
                      disabled={!canEditProfile}
                      placeholder="name@example.com"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2.5 text-white focus:outline-none focus:border-[#00e699] disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1.5">Phone Number</label>
                    <input
                      type="tel"
                      maxLength={20}
                      disabled={!canEditProfile}
                      placeholder="09XX XXX XXXX"
                      value={phoneNumberInput}
                      onChange={(e) => setPhoneNumberInput(e.target.value)}
                      className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2.5 text-white focus:outline-none focus:border-[#00e699] disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    onClick={resetModalState}
                    className="rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2 font-bold text-slate-300"
                  >
                    {canEditProfile ? 'Cancel' : 'Close'}
                  </button>
                  {canEditProfile && (
                    <button
                      disabled={!lastNameInput.trim() || !firstNameInput.trim() || submitting}
                      onClick={() => handleUpdateProfile('profile')}
                      className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-2 font-extrabold text-[#0b1329] shadow disabled:opacity-50"
                    >
                      {submitting ? 'Saving...' : 'Save Profile'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Modal Form: Picture */}
            {activeModal === 'picture' && (
              <div className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-400 font-semibold mb-2">Select Image File (Max 3MB)</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePictureChange}
                    className="w-full text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-[#162544] file:px-4 file:py-2 file:text-xs file:font-bold file:text-[#00e699] hover:file:bg-[#1f335c]"
                  />
                </div>
                {pictureInput && (
                  <div className="flex justify-center pt-2">
                    <img src={pictureInput} alt="Preview" className="w-24 h-24 rounded-full object-cover border-2 border-[#00e699]" />
                  </div>
                )}
                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    onClick={resetModalState}
                    className="rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2 font-bold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={!pictureInput || submitting}
                    onClick={() => handleUpdateProfile('picture')}
                    className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-2 font-extrabold text-[#0b1329] shadow disabled:opacity-50"
                  >
                    {submitting ? 'Saving...' : 'Save Picture'}
                  </button>
                </div>
              </div>
            )}

            {/* Modal Form: PIN */}
            {activeModal === 'pin' && (
              <div className="space-y-4 text-xs">
                {user?.hasPin && (
                  <div>
                    <label className="block text-slate-400 font-semibold mb-2">Current 4-Digit PIN</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      maxLength={4}
                      placeholder="e.g. 0000"
                      value={currentPinInput}
                      onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-3 text-white text-center font-mono text-lg tracking-[0.5em] focus:outline-none focus:border-[#00e699]"
                    />
                  </div>
                )}

                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label className="block text-slate-400 font-semibold">
                      {user?.hasPin ? 'New 4-Digit PIN' : 'Create 4-Digit PIN'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="text-[11px] text-[#00e699] hover:underline"
                    >
                      {showPassword ? '👁️ Hide' : '👁️‍🗨️ Show'}
                    </button>
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    maxLength={4}
                    placeholder="e.g. 1111"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-3 text-white text-center font-mono text-lg tracking-[0.5em] focus:outline-none focus:border-[#00e699]"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    onClick={resetModalState}
                    className="rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2 font-bold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={
                      pinInput.length !== 4 || 
                      (user?.hasPin && currentPinInput.length !== 4) || 
                      submitting
                    }
                    onClick={() => handleUpdateProfile('pin')}
                    className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-2 font-extrabold text-[#0b1329] shadow disabled:opacity-50"
                  >
                    {submitting ? 'Updating...' : (user?.hasPin ? 'Update PIN' : 'Create PIN')}
                  </button>
                </div>
              </div>
            )}

            {/* Modal Form: Password */}
            {activeModal === 'password' && (
              <div className="space-y-4 text-xs">
                {user?.hasPassword && (
                  <div>
                    <label className="block text-slate-400 font-semibold mb-2">Current Password</label>
                    <input
                      type="password"
                      placeholder="Enter current password"
                      value={currentPasswordInput}
                      onChange={(e) => setCurrentPasswordInput(e.target.value)}
                      className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-3 text-white focus:outline-none focus:border-[#00e699]"
                    />
                  </div>
                )}

                <div>
                  <div className="flex justify-between items-center mb-2">
                    <label className="block text-slate-400 font-semibold">
                      {user?.hasPassword ? 'New Password' : 'Create Password'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="text-[11px] text-[#00e699] hover:underline"
                    >
                      {showPassword ? '👁️ Hide' : '👁️‍🗨️ Show'}
                    </button>
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter secure password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-3 text-white focus:outline-none focus:border-[#00e699]"
                  />
                </div>

                {/* Password Criteria Checklist */}
                <div className="bg-[#0b1329] p-3 rounded-xl border border-slate-800 space-y-1.5 text-[11px]">
                  <p className={`flex items-center gap-2 ${hasMinLength ? 'text-[#00e699]' : 'text-slate-400'}`}>
                    <span>{hasMinLength ? '✓' : '•'}</span> At least 6 characters
                  </p>
                  <p className={`flex items-center gap-2 ${hasUpper ? 'text-[#00e699]' : 'text-slate-400'}`}>
                    <span>{hasUpper ? '✓' : '•'}</span> At least 1 uppercase letter (A-Z)
                  </p>
                  <p className={`flex items-center gap-2 ${hasLower ? 'text-[#00e699]' : 'text-slate-400'}`}>
                    <span>{hasLower ? '✓' : '•'}</span> At least 1 lowercase letter (a-z)
                  </p>
                  <p className={`flex items-center gap-2 ${hasNumber ? 'text-[#00e699]' : 'text-slate-400'}`}>
                    <span>{hasNumber ? '✓' : '•'}</span> At least 1 number (0-9)
                  </p>
                  <p className={`flex items-center gap-2 ${hasSpecial ? 'text-[#00e699]' : 'text-slate-400'}`}>
                    <span>{hasSpecial ? '✓' : '•'}</span> At least 1 special character (!@#$%^&*...)
                  </p>
                </div>

                <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    onClick={resetModalState}
                    className="rounded-xl bg-[#0b1329] border border-slate-700 px-4 py-2 font-bold text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={!isPasswordValid || (user?.hasPassword && !currentPasswordInput) || submitting}
                    onClick={() => handleUpdateProfile('password')}
                    className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-5 py-2 font-extrabold text-[#0d1527] shadow disabled:opacity-50"
                  >
                    {submitting ? 'Updating...' : (user?.hasPassword ? 'Update Password' : 'Create Password')}
                  </button>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#121c38]/60 py-10 px-6 text-center text-xs sm:text-sm text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
          
          {/* Copyright & Ecosystem */}
          <div className="text-left space-y-1">
            <p className="font-bold text-slate-200">© 2026 Koop-Siklo Platform • Happy Homes Housing Cooperative (HHHC)</p>
            <p className="text-[11px] text-slate-400">No-Cash Closed Loop Environmental Settlement Ecosystem</p>
          </div>

          {/* Partner Info */}
          <div className="flex items-center gap-3 bg-[#0b1329] px-4 py-2.5 rounded-2xl border border-slate-800">
            <img 
              src="/simss.jpeg" 
              alt="SIMSS Logo" 
              className="h-8 w-auto object-contain rounded-lg bg-white p-0.5"
            />
            <div className="text-left">
              <span className="block text-[10px] uppercase text-slate-400 font-semibold tracking-wider">Platform Partner</span>
              <span className="font-bold text-white text-xs">SIMSS — Digital Technology for Business Growth</span>
            </div>
          </div>

        </div>
      </footer>

    </div>
  );
}
