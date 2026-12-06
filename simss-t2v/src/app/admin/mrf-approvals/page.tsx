'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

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

export default function AdminMrfApprovalsPage() {
  const [submissions, setSubmissions] = useState<PendingApproval[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectionModalId, setRejectionModalId] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchPendingApprovals = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/admin/mrf-approvals', { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setSubmissions(json.submissions || []);
      } else {
        setMessage({ type: 'error', text: json.message || 'Failed to load pending MRF approvals.' });
      }
    } catch (err) {
      console.error('Fetch error:', err);
      setMessage({ type: 'error', text: 'Network error while loading pending approvals.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPendingApprovals();
  }, []);

  const handleAction = async (submissionId: string, action: 'APPROVE' | 'REJECT', reason?: string) => {
    setProcessingId(submissionId);
    setMessage(null);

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
        setMessage({ type: 'success', text: json.message || `Submission successfully ${action.toLowerCase()}d.` });
        setRejectionModalId(null);
        setRejectionReason('');
        fetchPendingApprovals();
      } else {
        setMessage({ type: 'error', text: json.message || 'Failed to process submission action.' });
      }
    } catch (err) {
      console.error('Action error:', err);
      setMessage({ type: 'error', text: 'Network error while processing action.' });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <main className="min-h-screen bg-[#0d1527] text-slate-100 p-6 sm:p-10 font-sans">
      <div className="mx-auto max-w-6xl space-y-8">
        
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-[#131e36] p-6 rounded-3xl border border-slate-800 shadow-xl">
          <div>
            <span className="text-[10px] uppercase font-bold text-amber-400 tracking-widest block">Administrator Gate (Gate B)</span>
            <h1 className="text-xl sm:text-2xl font-black text-white mt-0.5">MRF Submission Approvals & Token Release</h1>
            <p className="text-xs text-slate-400 mt-0.5">Review scale-verified waste drop-offs before authorizing member token credits.</p>
          </div>
          <Link href="/" className="rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold text-slate-200 border border-slate-700 transition">
            🏠 Home
          </Link>
        </div>

        {message && (
          <div className={`p-4 rounded-2xl border text-xs font-bold ${
            message.type === 'success' ? 'bg-[#004d33] border-[#00e699]/40 text-[#00e699]' : 'bg-rose-950/80 border-rose-600/50 text-rose-300'
          }`}>
            {message.text}
          </div>
        )}

        {/* Submissions List */}
        <div className="rounded-3xl bg-[#131e36] p-6 border border-slate-800 shadow-xl space-y-4">
          <h2 className="text-base font-bold text-white">Pending Administrative Sign-Off ({submissions.length})</h2>

          {loading ? (
            <div className="py-16 text-center text-slate-500 text-xs">Loading pending submissions...</div>
          ) : submissions.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs italic">No pending MRF submissions awaiting approval. All inspections cleared.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                    <th className="pb-3 px-3">Code / Member</th>
                    <th className="pb-3 px-3">Category</th>
                    <th className="pb-3 px-3 text-right">Actual Weight</th>
                    <th className="pb-3 px-3 text-right">Tokens Yield</th>
                    <th className="pb-3 px-3">Inspector</th>
                    <th className="pb-3 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {submissions.map((sub) => (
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
                            disabled={processingId === sub.submissionId}
                            onClick={() => handleAction(sub.submissionId, 'APPROVE')}
                            className="rounded-xl bg-[#00e699] hover:bg-[#00c885] px-3.5 py-1.5 text-[11px] font-black text-[#0d1527] shadow transition disabled:opacity-50"
                          >
                            {processingId === sub.submissionId ? '...' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            disabled={processingId === sub.submissionId}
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
      </div>

      {/* Rejection Modal */}
      {rejectionModalId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-[#131e36] border border-slate-700 rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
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
                  disabled={processingId === rejectionModalId}
                  onClick={() => handleAction(rejectionModalId, 'REJECT', rejectionReason)}
                  className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-black text-white transition disabled:opacity-50"
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}