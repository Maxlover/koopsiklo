import { redirect } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import {
  getCurrentMember,
  getMemberPreListings,
  getMemberLedger,
  getMemberVouchers,
  type PreListingRow,
} from '@/lib/member-dal';
import Link from 'next/link';

export const instant = false;

function formatDate(value: Date | string | null): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function formatDateTime(value: Date | string | null): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-PH', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPoints(value: number | null | undefined): string {
  return Number(value ?? 0).toFixed(2);
}

const STATUS_STYLES: Record<string, string> = {
  PENDING_INSPECTION: 'bg-amber-100 text-amber-800 border-amber-300',
  PENDING_ADMIN_APPROVAL: 'bg-blue-100 text-blue-800 border-blue-300',
  PENDING: 'bg-blue-100 text-blue-800 border-blue-300',
  APPROVED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  VERIFIED_ACCEPTED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  PARTIALLY_REJECTED: 'bg-orange-100 text-orange-800 border-orange-300',
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-300',
  EXPIRED: 'bg-red-100 text-red-700 border-red-300',
  REJECTED: 'bg-red-100 text-red-700 border-red-300',
  ISSUED: 'bg-blue-100 text-blue-800 border-blue-300',
  REDEEMED: 'bg-emerald-100 text-emerald-800 border-emerald-300',
};

function statusLabel(status: string | null | undefined): string {
  if ((status ?? '').toUpperCase() === 'PENDING') {
    return 'PENDING ADMIN APPROVAL';
  }
  return (status ?? 'UNKNOWN').replace(/_/g, ' ');
}

function getEffectivePreListingStatus(row: PreListingRow): string {
  const items = row.Items ?? [];
  if (items.length === 0) return row.Status ?? 'UNKNOWN';

  const statuses = items.map((i) => (i.LineStatus ?? '').toUpperCase());
  const hasPending = statuses.some(
    (s) => s === 'PENDING' || s === 'PENDING_ADMIN_APPROVAL' || s === 'PENDING_INSPECTION'
  );
  if (hasPending) return row.Status ?? 'PENDING_ADMIN_APPROVAL';

  const approvedCount = statuses.filter(
    (s) => s === 'APPROVED' || s === 'VERIFIED_ACCEPTED'
  ).length;
  const rejectedCount = statuses.filter((s) => s === 'REJECTED').length;

  if (approvedCount === items.length) return 'VERIFIED_ACCEPTED';
  if (rejectedCount === items.length) return 'REJECTED';
  if (approvedCount > 0 && rejectedCount > 0) return 'PARTIALLY_REJECTED';

  return row.Status ?? 'UNKNOWN';
}

export default async function MemberPortalPage() {
  const member = await getCurrentMember();

  if (!member || (member.RoleName !== 'CoopMember' && member.RoleName !== 'CoopAdmin')) {
    redirect('/auth/login?error=unauthorized');
  }

  const [preListings, ledger, vouchers] = await Promise.all([
    getMemberPreListings(member.UserId),
    getMemberLedger(member.UserId),
    getMemberVouchers(member.UserId),
  ]);

  const kycVerified = (member.KYCStatus ?? '').toUpperCase() === 'VERIFIED';

  const declaredKg = preListings.reduce(
    (sum, row) => sum + Number(row.EstimatedTotalWeightKg ?? 0),
    0,
  );

  // Compute Drop-offs based on the APPROVED status of Pre-Declaration detail lines
  const dropOffCount = preListings.filter((row) =>
    row.Items?.some((item) => {
      const lineStatus = (item.LineStatus ?? '').toUpperCase();
      return lineStatus === 'APPROVED' || lineStatus === 'VERIFIED_ACCEPTED';
    })
  ).length;

  return (
    <main className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold text-emerald-900">Member Portal Dashboard</h1>
            <p className="mt-1 text-sm text-slate-600">
              Track points earnings, active waste declarations, vouchers, and recycling impact.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/member/rewards"
              className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800"
            >
              <span>🛒</span> Browse Store Rewards
            </Link>
            <a
              href="/member/portal/pre-listing"
              className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800"
            >
              + New Pre-Listing
            </a>
            <Link
              href="/"
              className="rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-4 py-2.5 text-xs transition border border-slate-300"
            >
              🏠 Home
            </Link>
          </div>
        </header>

        {/* Member card */}
        <section className="grid gap-6 rounded-2xl bg-emerald-800 p-6 text-white shadow-lg sm:grid-cols-[1fr_auto]">
          <div className="space-y-3">
            <span
              className={`inline-block rounded-full border px-3 py-1 text-xs font-bold tracking-wide ${
                kycVerified
                  ? 'border-emerald-300/60 bg-emerald-700/60 text-emerald-100'
                  : 'border-amber-300/60 bg-amber-700/40 text-amber-100'
              }`}
            >
              KYC Verified: {member.KYCStatus ?? 'PENDING'}
            </span>

            <div className="flex items-start gap-4">
              {member.Picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={member.Picture}
                  alt={`${member.FullName} photo`}
                  className="h-20 w-20 flex-none rounded-xl border-2 border-white/40 object-cover"
                />
              ) : (
                <div className="flex h-20 w-20 flex-none items-center justify-center rounded-xl border-2 border-dashed border-white/40 text-xs text-white/70">
                  No photo
                </div>
              )}
              <div>
                <h2 className="text-2xl font-bold">{member.FullName}</h2>
                <p className="mt-1 text-sm text-emerald-100">
                  Code: <span className="font-semibold">{member.MemberCode}</span>
                </p>
                <p className="mt-1 text-sm text-emerald-100">
                  {[member.Barangay, member.City, member.Province].filter(Boolean).join(', ') || '—'}
                </p>
              </div>
            </div>

            <dl className="grid grid-cols-3 gap-4 border-t border-white/20 pt-4">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-emerald-200">
                  Total Points Balance
                </dt>
                <dd className="text-2xl font-extrabold text-amber-300">
                  {formatPoints(member.TotalTokenBalance)} <span className="text-sm">pts</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-emerald-200">
                  Declared Weight
                </dt>
                <dd className="text-2xl font-extrabold">
                  {declaredKg.toFixed(1)} <span className="text-sm">kg</span>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-emerald-200">
                  Drop-offs
                </dt>
                <dd className="text-2xl font-extrabold">{dropOffCount}</dd>
              </div>
            </dl>
          </div>

          <div className="flex flex-col items-center justify-center gap-2 rounded-xl bg-white p-4">
            <QRCodeSVG value={member.QRCodeIdentifier} size={132} level="M" />
            <p className="text-xs font-semibold text-slate-600">{member.MemberCode}</p>
          </div>
        </section>

        {/* Voucher Status History Section */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-slate-800">
            Voucher Status History
            <span className="ml-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-semibold text-slate-600">
              {vouchers.length}
            </span>
          </h2>

          {vouchers.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              You have no store reward vouchers yet. Redeem your accumulated points in store rewards.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Voucher Code</th>
                    <th className="py-2 pr-4 font-semibold">Reward Item</th>
                    <th className="py-2 pr-4 font-semibold">Value</th>
                    <th className="py-2 pr-4 font-semibold">Issued Date</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 font-semibold">Redeemed At</th>
                  </tr>
                </thead>
                <tbody>
                  {vouchers.map((v) => (
                    <tr key={v.VoucherId} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 pr-4 font-mono font-semibold text-slate-800">{v.VoucherCode}</td>
                      <td className="py-2 pr-4 text-slate-700">{v.RewardName}</td>
                      <td className="py-2 pr-4 font-semibold text-emerald-700">
                        {formatPoints(v.TokenValueEquivalent)} pts
                      </td>
                      <td className="py-2 pr-4 text-slate-600">{formatDate(v.IssuedAt)}</td>
                      <td className="py-2 pr-4">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                            STATUS_STYLES[v.Status ?? ''] ??
                            'border-slate-300 bg-slate-100 text-slate-700'
                          }`}
                        >
                          {statusLabel(v.Status)}
                        </span>
                      </td>
                      <td className="py-2 text-slate-600">{formatDateTime(v.RedeemedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Pre-listings Section with Details View Option */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-slate-800">
            Your Waste Pre-Declarations
            <span className="ml-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-sm font-semibold text-slate-600">
              {preListings.length}
            </span>
          </h2>

          {preListings.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              You have no pre-listings yet. Declare your recyclables before heading to the MRF so the
              inspector can verify them on arrival.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {preListings.map((row) => {
                const effectiveStatus = getEffectivePreListingStatus(row);

                return (
                  <details
                    key={row.PreListingId}
                    className="group rounded-xl border border-slate-200 bg-white px-4 py-3 transition hover:border-slate-300"
                  >
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 list-none">
                      <div>
                        <p className="font-semibold text-slate-800">{row.PreListingCode}</p>
                        <p className="text-xs text-slate-500">
                          Declared {formatDateTime(row.DeclaredAt)} · {row.ItemCount} item
                          {row.ItemCount === 1 ? '' : 's'} ·{' '}
                          {Number(row.EstimatedTotalWeightKg ?? 0).toFixed(1)} kg
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-sm font-bold text-emerald-700">
                          {formatPoints(row.EstimatedTokensYield)} pts
                        </span>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs font-bold ${
                            STATUS_STYLES[effectiveStatus] ??
                            'border-slate-300 bg-slate-100 text-slate-700'
                          }`}
                        >
                          {statusLabel(effectiveStatus)}
                        </span>
                      </div>
                    </summary>

                    {/* Expandable itemized breakdown */}
                    <div className="mt-4 border-t border-slate-100 pt-3 text-xs">
                      <p className="font-bold uppercase tracking-wider text-slate-400 mb-2">
                        Itemized Scale Inspection &amp; Breakdown
                      </p>
                      {row.Items && row.Items.length > 0 ? (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left">
                            <thead>
                              <tr className="border-b border-slate-100 text-slate-400">
                                <th className="py-1.5 pr-3 font-semibold">Category</th>
                                <th className="py-1.5 pr-3 font-semibold">Line Status</th>
                                <th className="py-1.5 pr-3 font-semibold">Declared (Est.)</th>
                                <th className="py-1.5 pr-3 font-semibold">MRF Inspected (Actual)</th>
                                <th className="py-1.5 font-semibold text-right">Points Earned</th>
                              </tr>
                            </thead>
                            <tbody>
                              {row.Items.map((item, idx) => {
                                const effectiveLineStatus = (
                                  item.LineStatus ??
                                  row.Status ??
                                  'UNKNOWN'
                                ).toUpperCase();
                                const hasActualWeight =
                                  item.ActualWeightKg !== null && item.ActualWeightKg !== undefined;
                                const isLineApproved =
                                  effectiveLineStatus === 'APPROVED' ||
                                  effectiveLineStatus === 'VERIFIED_ACCEPTED';
                                const isLineRejected = effectiveLineStatus === 'REJECTED';
                                const isAwaitingAdmin =
                                  effectiveLineStatus === 'PENDING' ||
                                  effectiveLineStatus === 'PENDING_ADMIN_APPROVAL';

                                return (
                                  <tr
                                    key={item.PreListingItemId ?? idx}
                                    className="border-b border-slate-50 last:border-0 font-mono"
                                  >
                                    <td className="py-2 pr-3 font-medium text-slate-700 font-sans">
                                      {item.CategoryName}
                                      {item.IsExtraItem === 1 && (
                                        <span className="ml-2 text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-bold font-sans">
                                          Extra Item
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 pr-3 font-sans">
                                      <span
                                        className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                                          STATUS_STYLES[effectiveLineStatus] ??
                                          'border-slate-300 bg-slate-100 text-slate-700'
                                        }`}
                                      >
                                        {statusLabel(effectiveLineStatus)}
                                      </span>
                                    </td>
                                    <td className="py-2 pr-3 text-slate-500">
                                      {Number(item.EstimatedWeightKg ?? 0).toFixed(2)} kg
                                    </td>
                                    <td className="py-2 pr-3 font-bold text-slate-800">
                                      {hasActualWeight ? (
                                        `${Number(item.ActualWeightKg).toFixed(2)} kg`
                                      ) : (
                                        <span className="text-slate-400 italic font-sans font-normal">
                                          Pending inspection
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-2 text-right font-bold text-emerald-700">
                                      {isLineApproved && item.ActualTokens != null ? (
                                        `+${formatPoints(item.ActualTokens)} pts`
                                      ) : isLineRejected ? (
                                        <span className="text-red-600 italic font-sans font-normal">
                                          Rejected (0.00 pts)
                                        </span>
                                      ) : isAwaitingAdmin || hasActualWeight ? (
                                        <span className="text-blue-600 italic font-sans font-normal">
                                          Pending Admin Release
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 italic font-sans font-normal">
                                          —
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-slate-500 italic">
                          No specific item breakdown recorded for this declaration.
                        </p>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </section>

        {/* Ledger Section */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-slate-800">Auditable Points Ledger</h2>

          {ledger.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
              No points movements yet. Points appear here once an MRF inspector approves a drop-off.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-4 font-semibold">Date</th>
                    <th className="py-2 pr-4 font-semibold">Type</th>
                    <th className="py-2 pr-4 font-semibold">Amount</th>
                    <th className="py-2 pr-4 font-semibold">Balance After</th>
                    <th className="py-2 font-semibold">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((row) => (
                    <tr key={row.TransactionId} className="border-b border-slate-100 last:border-0">
                      <td className="py-2 pr-4 text-slate-600">{formatDate(row.CreatedAt)}</td>
                      <td className="py-2 pr-4 font-mono text-xs text-slate-700">
                        {row.TransactionType}
                      </td>
                      <td className="py-2 pr-4 font-semibold text-emerald-700">
                        {Number(row.TokenAmount ?? 0) >= 0 ? '+' : ''}
                        {formatPoints(row.TokenAmount)} pts
                      </td>
                      <td className="py-2 pr-4 text-slate-700">
                        {formatPoints(row.BalanceAfterTransaction)} pts
                      </td>
                      <td className="py-2 text-slate-600">{row.Remarks ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Account summary */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-bold text-slate-800">Account Summary</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Phone Number
              </dt>
              <dd className="mt-0.5 flex items-center gap-2 font-medium text-slate-800">
                <span>{member.PhoneNumber ?? '—'}</span>
                {member.PhoneNumber && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                      member.IsVerifiedPhoneNumber
                        ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                        : 'border-amber-300 bg-amber-100 text-amber-800'
                    }`}
                  >
                    {member.IsVerifiedPhoneNumber ? '✓ Verified' : 'Unverified'}
                  </span>
                )}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Email Address
              </dt>
              <dd className="mt-0.5 font-medium text-slate-800">{member.Email ?? '—'}</dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Member Since
              </dt>
              <dd className="mt-0.5 font-medium text-slate-800">{formatDate(member.CreatedDate)}</dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Barangay Location
              </dt>
              <dd className="mt-0.5 font-medium text-slate-800">{member.Barangay ?? '—'}</dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Cooperative Membership
              </dt>
              <dd className="mt-1">
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    member.IsVerifiedCoopMember
                      ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                      : member.IsMemberOfCoop
                      ? 'border-amber-300 bg-amber-100 text-amber-800'
                      : 'border-slate-300 bg-slate-100 text-slate-600'
                  }`}
                >
                  {member.IsVerifiedCoopMember
                    ? '✓ Verified Coop Member'
                    : member.IsMemberOfCoop
                    ? 'Pending Verification'
                    : 'Not Declared'}
                </span>
              </dd>
            </div>

            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Orientation &amp; Training
              </dt>
              <dd className="mt-1">
                <span
                  className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                    member.IsVerifiedUndergoTraining
                      ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                      : member.IsUndergoTraining
                      ? 'border-amber-300 bg-amber-100 text-amber-800'
                      : 'border-slate-300 bg-slate-100 text-slate-600'
                  }`}
                >
                  {member.IsVerifiedUndergoTraining
                    ? '✓ Verified Completed'
                    : member.IsUndergoTraining
                    ? 'Pending Verification'
                    : 'Not Completed'}
                </span>
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </main>
  );
}