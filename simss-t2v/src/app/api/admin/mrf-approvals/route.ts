import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

//export const dynamic = 'force-dynamic';

// GET: Fetch pending MRF submissions awaiting Admin Approval (Gate B)
export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const pool = await getDbConnection();

    // Verify CoopAdmin / Admin role
    const userRoleRes = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`SELECT TRIM(r.RoleName) AS roleName FROM dbo.Users u INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId WHERE u.UserId = CAST(@UserId AS uniqueidentifier)`);

    const roleName = userRoleRes.recordset[0]?.roleName;
    if (roleName !== 'CoopAdmin' && roleName !== 'Admin') {
      return NextResponse.json({ success: false, message: 'Access Denied: Administrator privileges required.' }, { status: 403 });
    }

    const result = await pool.request().query(`
      SELECT 
        s.SubmissionId AS submissionId,
        ISNULL(pl.PreListingCode, 'WALK-IN') AS preListingCode,
        m.FullName AS memberName,
        m.MemberCode AS memberCode,
        i.FullName AS inspectorName,
        c.CategoryName AS categoryName,
        s.ActualWeightKg AS actualWeightKg,
        s.TokensEarned AS tokensEarned,
        s.SubmittedAt AS submittedAt
      FROM dbo.WasteSubmissions s
      INNER JOIN dbo.Users m ON m.UserId = s.MemberId
      INNER JOIN dbo.Users i ON i.UserId = s.InspectorId
      INNER JOIN dbo.WasteCategories c ON c.CategoryId = s.CategoryId
      LEFT JOIN dbo.WastePreListings pl ON pl.PreListingId = s.PreListingId
      WHERE s.AdminApprovalStatus = 'PENDING'
      ORDER BY s.SubmittedAt DESC
    `);

    return NextResponse.json({
      success: true,
      submissions: result.recordset,
    });
  } catch (error: any) {
    console.error('Failed to fetch pending MRF approvals:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

// POST: Admin Approval (Gate B) or Rejection of MRF Inspection Submission
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { submissionId, action, rejectionReason } = body;

    if (!submissionId || !['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Invalid submission ID or action payload.' }, { status: 400 });
    }

    const pool = await getDbConnection();

    // Verify CoopAdmin / Admin role
    const userRoleRes = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`SELECT TRIM(r.RoleName) AS roleName FROM dbo.Users u INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId WHERE u.UserId = CAST(@UserId AS uniqueidentifier)`);

    const roleName = userRoleRes.recordset[0]?.roleName;
    if (roleName !== 'CoopAdmin' && roleName !== 'Admin') {
      return NextResponse.json({ success: false, message: 'Access Denied: Administrator privileges required.' }, { status: 403 });
    }

    const transaction = pool.transaction();
    await transaction.begin();

    try {
      // 1. Fetch Submission Details
      const subRes = await transaction.request()
        .input('SubmissionId', sql.UniqueIdentifier, submissionId)
        .query(`
          SELECT MemberId, TokensEarned, ActualWeightKg, AdminApprovalStatus 
          FROM dbo.WasteSubmissions 
          WHERE SubmissionId = CAST(@SubmissionId AS uniqueidentifier)
        `);

      if (subRes.recordset.length === 0) {
        await transaction.rollback();
        return NextResponse.json({ success: false, message: 'Submission record not found.' }, { status: 404 });
      }

      const submission = subRes.recordset[0];
      if (submission.AdminApprovalStatus !== 'PENDING') {
        await transaction.rollback();
        return NextResponse.json({ success: false, message: 'This submission has already been processed.' }, { status: 400 });
      }

      const memberId = submission.MemberId;
      const tokensEarned = Number(submission.TokensEarned || 0);
      const actualWeight = Number(submission.ActualWeightKg || 0);

      if (action === 'APPROVE') {
        // 2a. Get current member balance
        const memberRes = await transaction.request()
          .input('MemberId', sql.UniqueIdentifier, memberId)
          .query(`SELECT TotalTokenBalance FROM dbo.Users WHERE UserId = CAST(@MemberId AS uniqueidentifier)`);

        const currentBalance = Number(memberRes.recordset[0]?.TotalTokenBalance || 0);
        const newBalance = currentBalance + tokensEarned;

        // 2b. Update member points balance
        await transaction.request()
          .input('MemberId', sql.UniqueIdentifier, memberId)
          .input('NewBalance', sql.Decimal(10, 2), newBalance)
          .query(`
            UPDATE dbo.Users
            SET TotalTokenBalance = @NewBalance
            WHERE UserId = CAST(@MemberId AS uniqueidentifier)
          `);

        // 2c. Insert audit entry into TokenLedger
        await transaction.request()
          .input('TransactionId', sql.UniqueIdentifier, crypto.randomUUID())
          .input('MemberId', sql.UniqueIdentifier, memberId)
          .input('TransactionType', sql.VarChar, 'CREDIT_WASTE_EARN')
          .input('TokenAmount', sql.Decimal(10, 2), tokensEarned)
          .input('BalanceAfterTransaction', sql.Decimal(10, 2), newBalance)
          .input('Remarks', sql.VarChar, `Gate B Admin approval & token credit (${actualWeight.toFixed(1)} kg)`)
          .query(`
            INSERT INTO dbo.TokenLedger (TransactionId, MemberId, TransactionType, TokenAmount, BalanceAfterTransaction, Remarks, CreatedAt)
            VALUES (CAST(@TransactionId AS uniqueidentifier), CAST(@MemberId AS uniqueidentifier), @TransactionType, @TokenAmount, @BalanceAfterTransaction, @Remarks, SYSDATETIME())
          `);

        // 2d. Update WasteSubmissions status
        await transaction.request()
          .input('SubmissionId', sql.UniqueIdentifier, submissionId)
          .input('AdminId', sql.UniqueIdentifier, session.userId)
          .query(`
            UPDATE dbo.WasteSubmissions
            SET AdminApprovalStatus = 'APPROVED',
                Status = 'VERIFIED_ACCEPTED',
                AdminApprovedById = CAST(@AdminId AS uniqueidentifier),
                AdminApprovedAt = SYSDATETIME()
            WHERE SubmissionId = CAST(@SubmissionId AS uniqueidentifier)
          `);

        await transaction.commit();
        return NextResponse.json({
          success: true,
          message: `Successfully approved submission and credited +${tokensEarned.toFixed(2)} tokens to member!`,
        });

      } else {
        // REJECT Action
        await transaction.request()
          .input('SubmissionId', sql.UniqueIdentifier, submissionId)
          .input('AdminId', sql.UniqueIdentifier, session.userId)
          .input('Reason', sql.VarChar, rejectionReason || 'Rejected by Administrator')
          .query(`
            UPDATE dbo.WasteSubmissions
            SET AdminApprovalStatus = 'REJECTED',
                Status = 'REJECTED',
                AdminApprovedById = CAST(@AdminId AS uniqueidentifier),
                AdminApprovedAt = SYSDATETIME(),
                AdminRejectionReason = @Reason
            WHERE SubmissionId = CAST(@SubmissionId AS uniqueidentifier)
          `);

        await transaction.commit();
        return NextResponse.json({
          success: true,
          message: 'MRF submission rejected successfully.',
        });
      }

    } catch (txError: any) {
      await transaction.rollback();
      throw txError;
    }
  } catch (error: any) {
    console.error('MRF admin approval action failed:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}