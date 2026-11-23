'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';

type Category = {
  CategoryId: number | string;
  CategoryName: string;
  TokenMultiplierPerKg: number;
};

type Item = {
  id: string;
  categoryId: number | string;
  categoryName: string;
  weightKg: number;
  tokens: number;
};

type MemberInfo = {
  FullName: string;
  MemberCode: string;
  Barangay: string | null;
};

type ConfirmationData = {
  preListingCode: string;
  declaredAt: string;
  totalWeight: number;
  totalYield: number;
};

export default function PreListingPage() {
  const router = useRouter();
  const [member, setMember] = useState<MemberInfo | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string | number>('');
  const [weightInput, setWeightInput] = useState<string>('');
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationData | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const [profileRes, catRes] = await Promise.all([
          fetch('/api/member/profile').then((r) => r.json()).catch(() => null),
          fetch('/api/member/pre-listings').then((r) => r.json()).catch(() => null),
        ]);

        if (profileRes?.success && profileRes.member) {
          setMember(profileRes.member);
        } else {
          setMember({
            FullName: 'Cooperative Member',
            MemberCode: '04212005-00021',
            Barangay: 'Bucal',
          });
        }

        if (catRes?.success && catRes.categories) {
          setCategories(catRes.categories);
          if (catRes.categories.length > 0) {
            setSelectedCatId(catRes.categories[0].CategoryId);
          }
        }
      } catch (err) {
        console.error('Failed to load pre-listing data:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const weight = parseFloat(weightInput);
    if (!weight || weight <= 0) {
      setError('Please enter a valid weight in kg.');
      return;
    }

    const cat = categories.find((c) => String(c.CategoryId) === String(selectedCatId));
    if (!cat) {
      setError('Please select a valid waste category.');
      return;
    }

    const multiplier = Number(cat.TokenMultiplierPerKg ?? 1);
    const tokens = weight * multiplier;

    const newItem: Item = {
      id: crypto.randomUUID(),
      categoryId: cat.CategoryId,
      categoryName: cat.CategoryName,
      weightKg: weight,
      tokens: tokens,
    };

    setItems([...items, newItem]);
    setWeightInput('');
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter((i) => i.id !== id));
  };

  const totalEstimatedPoints = items.reduce((sum, i) => sum + i.tokens, 0);

  const handleSubmitPreListing = async () => {
    if (items.length === 0) {
      setError('Please add at least one recyclable item before submitting.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/member/pre-listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to submit pre-listing.');
      }

      setConfirmation(data.preListing);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred during submission.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100">
        <p className="text-emerald-800 font-semibold animate-pulse">Loading Waste Self-Assessment...</p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-4 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-3xl rounded-3xl bg-white p-6 sm:p-10 shadow-xl border border-emerald-100 space-y-6">
        
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-extrabold text-emerald-900 tracking-tight">
            Koop-Siklo - Waste Self-Assessment
          </h1>
          <p className="text-sm text-slate-600">
            Pre-list your recyclables before visiting the MRF / Eco Store to view estimated point yields.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/60 p-4 text-xs sm:text-sm">
          <div>
            <span className="block font-bold text-emerald-800 uppercase tracking-wide">Member Name</span>
            <span className="font-semibold text-slate-800 text-base">{member?.FullName || '—'}</span>
          </div>
          <div>
            <span className="block font-bold text-emerald-800 uppercase tracking-wide">Member Code</span>
            <span className="font-semibold text-slate-800 text-base font-mono">{member?.MemberCode || '—'}</span>
          </div>
          <div>
            <span className="block font-bold text-emerald-800 uppercase tracking-wide">Barangay</span>
            <span className="font-semibold text-slate-800 text-base">{member?.Barangay || '—'}</span>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700 text-center font-medium">
            {error}
          </div>
        )}

        {confirmation ? (
          <div className="space-y-6 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 text-center">
            <h2 className="text-2xl font-bold text-emerald-900">Pre-Listing Confirmation</h2>
            <p className="text-sm text-slate-600">
              Present this Transaction Code or QR Code to the MRF Inspector upon arrival.
            </p>

            <div className="flex justify-center my-4">
              <div className="rounded-2xl bg-white p-4 shadow-md border border-slate-200 inline-block">
                <QRCodeSVG value={confirmation.preListingCode} size={180} level="M" />
              </div>
            </div>

            <div className="max-w-md mx-auto rounded-2xl bg-white p-4 border border-emerald-200 text-left space-y-2 text-sm shadow-sm">
              <div className="flex justify-between border-b pb-2">
                <span className="text-slate-500 font-medium">Transaction Code:</span>
                <span className="font-bold text-emerald-800 font-mono">{confirmation.preListingCode}</span>
              </div>
              <div className="flex justify-between border-b pb-2">
                <span className="text-slate-500 font-medium">Member:</span>
                <span className="font-semibold text-slate-800">{member?.FullName} ({member?.MemberCode})</span>
              </div>
              <div className="flex justify-between border-b pb-2">
                <span className="text-slate-500 font-medium">Date & Time:</span>
                <span className="font-semibold text-slate-800">{confirmation.declaredAt}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-slate-500 font-medium">Estimated Yield:</span>
                <span className="font-extrabold text-emerald-700 text-base">{Number(confirmation.totalYield ?? 0).toFixed(2)} Points</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 justify-center pt-2">
              <button
                onClick={() => setConfirmation(null)}
                className="rounded-xl bg-emerald-700 px-6 py-3 text-sm font-bold text-white transition hover:bg-emerald-800 shadow"
              >
                Create New Pre-Listing
              </button>
              <button
                onClick={() => router.push('/member/portal')}
                className="rounded-xl bg-slate-200 px-6 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-300 shadow"
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        ) : (
          <>
            <form onSubmit={handleAddItem} className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[1fr_200px_auto] items-end">
              <div>
                <label className="block text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1">
                  Waste Category
                </label>
                <select
                  value={selectedCatId}
                  onChange={(e) => setSelectedCatId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
                >
                  {categories.map((cat) => (
                    <option key={cat.CategoryId} value={cat.CategoryId}>
                      {cat.CategoryName} ({Number(cat.TokenMultiplierPerKg ?? 0).toFixed(2)} pts/kg)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1">
                  Est. Weight (kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  placeholder="e.g. 2.5"
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-800 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="rounded-xl bg-emerald-700 px-6 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800 h-[42px]"
              >
                + Add
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-emerald-50/70 border-b border-emerald-100 text-xs uppercase tracking-wide text-emerald-900 font-bold">
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Est. Weight</th>
                    <th className="py-3 px-4">Est. Points</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-sm text-slate-400">
                        No items added yet. Select a category and weight above to add recyclables.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr key={item.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/50">
                        <td className="py-3 px-4 font-semibold text-slate-800">{item.categoryName}</td>
                        <td className="py-3 px-4 text-slate-600">{item.weightKg} kg</td>
                        <td className="py-3 px-4 font-bold text-emerald-700">{item.tokens.toFixed(2)}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="text-xs font-bold text-red-600 hover:text-red-800 transition"
                          >
                            REMOVE
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>

              <div className="flex items-center justify-between bg-emerald-50/80 px-6 py-4 border-t border-emerald-100 font-bold">
                <span className="text-emerald-900 text-base">Total Estimated Yield:</span>
                <span className="text-emerald-800 text-xl font-extrabold">{totalEstimatedPoints.toFixed(2)} Points</span>
              </div>
            </div>

            <button
              type="button"
              disabled={submitting || items.length === 0}
              onClick={handleSubmitPreListing}
              className="w-full rounded-2xl bg-emerald-700 py-4 text-center text-base font-bold text-white transition hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
            >
              {submitting ? 'Submitting Pre-Listing...' : 'Submit & Generate Transaction Code'}
            </button>
          </>
        )}

        <footer className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/80 p-4 text-xs text-emerald-900 space-y-1.5 shadow-sm">
          <p className="font-semibold text-emerald-950 flex items-center gap-1.5">
            <span>ℹ️</span> Important Notice / Paalala:
          </p>
          <p>
            <strong>Note:</strong> This self-assessment is for estimation purposes only. Any discrepancy to the actual MRF inspection will be subject to final verification and weighing upon drop-off.
          </p>
          <p className="italic text-emerald-800">
            (Ang self-assessment na ito ay para sa pagtatantiya lamang. Ang anumang pagkakaiba sa aktwal na MRF inspection ay dadaan sa pinal na beripikasyon at pagtimbang sa pagdadala rito.)
          </p>
        </footer>

      </div>
    </main>
  );
}