import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

//export const dynamic = 'force-dynamic';

export type MemberProfile = {
  UserId: string;
  MemberCode: string;
  QRCodeIdentifier: string;
  FullName: string;
  Email: string | null;
  PhoneNumber: string | null;
  Region: string | null;
  Province: string | null;
  City: string | null;
  Barangay: string | null;
  Picture: string | null;
  KYCStatus: string | null;
  TotalTokenBalance: number;
  IsMemberOfCoop: boolean;
  IsUndergoTraining: boolean;
  IsVerifiedPhoneNumber: boolean;
  IsVerifiedCoopMember: boolean;
  IsVerifiedUndergoTraining: boolean;
  RoleName: string;
  CreatedDate: Date | null;
};

const PROFILE_COLUMNS = `
  u.UserId, u.MemberCode, u.QRCodeIdentifier, u.FullName, u.Email, u.PhoneNumber,
  u.Region, u.Province, u.City, u.Barangay, u.Picture, u.KYCStatus,
  u.TotalTokenBalance, u.IsMemberOfCoop, u.IsUndergoTraining,
  u.IsVerifiedPhoneNumber, u.IsVerifiedCoopMember, u.IsVerifiedUndergoTraining,
  u.CreatedDate, r.RoleName
`;

export async function getCurrentMember(): Promise<MemberProfile | null> {
  const session = await getSession();
  if (!session) return null;

  try {
    const pool = await getDbConnection();
    const result = await pool
      .request()
      .input('UserId', session.userId)
      .query<MemberProfile & { SessionEpoch: number; IsActive: boolean }>(`
        SELECT ${PROFILE_COLUMNS}, ISNULL(u.SessionEpoch, 0) AS SessionEpoch, ISNULL(u.IsActive, 1) AS IsActive
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const member = result.recordset[0];
    if (!member) return null;

    if (!member.IsActive || (member.SessionEpoch ?? 0) !== (session.epoch ?? 0)) return null;

    return member;
  } catch (error) {
    console.error('getCurrentMember error:', error);
    return null;
  }
}

export type PreListingItemRow = {
  PreListingItemId: string;
  SubmissionId: string | null;
  CategoryName: string;
  EstimatedWeightKg: number;
  EstimatedTokens: number;
  ActualWeightKg: number | null;
  ActualTokens: number | null;
  LineStatus: string | null;
  IsExtraItem: number;
};

export type PreListingRow = {
  PreListingId: string;
  PreListingCode: string;
  Status: string | null;
  DeclaredAt: Date | null;
  ExpiresAt: Date | null;
  EstimatedTotalWeightKg: number;
  EstimatedTokensYield: number;
  ItemCount: number;
  Items: PreListingItemRow[];
};

export async function getMemberPreListings(userId: string): Promise<PreListingRow[]> {
  const pool = await getDbConnection();
  const result = await pool
    .request()
    .input('MemberId', userId)
    .query<{
      PreListingId: string;
      PreListingCode: string;
      Status: string | null;
      DeclaredAt: Date | null;
      ExpiresAt: Date | null;
      EstimatedTotalWeightKg: number;
      EstimatedTokensYield: number;
      ItemCount: number;
    }>(`
      SELECT
        p.PreListingId,
        p.PreListingCode,
        p.Status,
        p.DeclaredAt,
        p.ExpiresAt,
        p.EstimatedTotalWeightKg,
        p.EstimatedTokensYield,
        (
          (SELECT COUNT(*) FROM dbo.WastePreListingItems i WHERE i.PreListingId = p.PreListingId) +
          (SELECT COUNT(*) FROM dbo.WasteSubmissions s WHERE s.PreListingId = p.PreListingId AND s.CategoryId NOT IN (SELECT CategoryId FROM dbo.WastePreListingItems WHERE PreListingId = p.PreListingId))
        ) AS ItemCount
      FROM dbo.WastePreListings p
      WHERE p.MemberId = CAST(@MemberId AS uniqueidentifier)
      ORDER BY p.DeclaredAt DESC
    `);

  const preListings = result.recordset;

  const detailedPreListings = await Promise.all(
    preListings.map(async (pl) => {
      const preListItemsResult = await pool
        .request()
        .input('PreListingId', pl.PreListingId)
        .query<PreListingItemRow>(`
          SELECT 
            i.PreListingItemId,
            s.SubmissionId,
            c.CategoryName,
            i.EstimatedWeightKg,
            i.EstimatedTokens,
            s.ActualWeightKg,
            s.TokensEarned AS ActualTokens,
            CASE 
              WHEN s.SubmissionId IS NOT NULL THEN ISNULL(s.AdminApprovalStatus, 'PENDING')
              ELSE p.Status
            END AS LineStatus,
            0 AS IsExtraItem
          FROM dbo.WastePreListingItems i
          INNER JOIN dbo.WastePreListings p ON p.PreListingId = i.PreListingId
          INNER JOIN dbo.WasteCategories c ON c.CategoryId = i.CategoryId
          LEFT JOIN dbo.WasteSubmissions s ON s.PreListingId = i.PreListingId AND s.CategoryId = i.CategoryId
          WHERE i.PreListingId = CAST(@PreListingId AS uniqueidentifier)
        `);

      const extraItemsResult = await pool
        .request()
        .input('PreListingId', pl.PreListingId)
        .query<PreListingItemRow>(`
          SELECT 
            s.SubmissionId AS PreListingItemId,
            s.SubmissionId,
            c.CategoryName,
            0.00 AS EstimatedWeightKg,
            0.00 AS EstimatedTokens,
            s.ActualWeightKg,
            s.TokensEarned AS ActualTokens,
            ISNULL(s.AdminApprovalStatus, 'PENDING') AS LineStatus,
            1 AS IsExtraItem
          FROM dbo.WasteSubmissions s
          INNER JOIN dbo.WasteCategories c ON c.CategoryId = s.CategoryId
          WHERE s.PreListingId = CAST(@PreListingId AS uniqueidentifier)
            AND s.CategoryId NOT IN (
              SELECT CategoryId FROM dbo.WastePreListingItems WHERE PreListingId = CAST(@PreListingId AS uniqueidentifier)
            )
        `);

      return {
        ...pl,
        Items: [...preListItemsResult.recordset, ...extraItemsResult.recordset],
      };
    })
  );

  return detailedPreListings;
}

export type LedgerRow = {
  TransactionId: string;
  TransactionType: string;
  TokenAmount: number;
  BalanceAfterTransaction: number;
  Remarks: string | null;
  CreatedAt: Date | null;
};

export async function getMemberLedger(userId: string): Promise<LedgerRow[]> {
  const pool = await getDbConnection();
  const result = await pool
    .request()
    .input('MemberId', userId)
    .query<LedgerRow>(`
      SELECT
        TransactionId, TransactionType, TokenAmount, BalanceAfterTransaction, Remarks, CreatedAt
      FROM dbo.TokenLedger
      WHERE MemberId = CAST(@MemberId AS uniqueidentifier)
      ORDER BY CreatedAt DESC
    `);
  return result.recordset;
}

export type VoucherRow = {
  VoucherId: string;
  VoucherCode: string;
  TokenValueEquivalent: number;
  Status: string | null;
  IssuedAt: Date | null;
  ExpiresAt: Date | null;
  RedeemedAt: Date | null;
  RewardName: string;
};

export async function getMemberVouchers(userId: string): Promise<VoucherRow[]> {
  const pool = await getDbConnection();
  const result = await pool
    .request()
    .input('MemberId', userId)
    .query<VoucherRow>(`
      SELECT 
        v.VoucherId,
        v.VoucherCode,
        v.TokenValueEquivalent,
        v.Status,
        v.IssuedAt,
        v.ExpiresAt,
        v.RedeemedAt,
        ISNULL(r.RewardName, 'Coop Benefit Voucher') AS RewardName
      FROM dbo.Vouchers v
      LEFT JOIN dbo.RedemptionRequests rr ON v.RedemptionId = rr.RedemptionId
      LEFT JOIN dbo.RewardItems r ON rr.RewardId = r.RewardId
      WHERE v.MemberId = CAST(@MemberId AS uniqueidentifier)
      ORDER BY v.IssuedAt DESC
    `);
  return result.recordset;
}