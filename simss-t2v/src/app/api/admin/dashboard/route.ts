import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const pool = await getDbConnection();
    
    // 1. Verify User Role via Active Session
    const userRoleRes = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`
        SELECT TRIM(r.RoleName) AS roleName
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const userRole = userRoleRes.recordset[0]?.roleName;
    if (userRole !== 'CoopAdmin' && userRole !== 'Admin') {
      return NextResponse.json({ success: false, message: 'Access Denied: Requires CoopAdmin role' }, { status: 403 });
    }

    // 2. Fetch Pending KYC Applicants for CoopMember
    const pendingRes = await pool.request().query(`
      SELECT 
        u.UserId AS userId,
        TRIM(u.MemberCode) AS memberCode,
        TRIM(u.FullName) AS fullName,
        TRIM(u.PhoneNumber) AS phoneNumber,
        TRIM(u.Email) AS email,
        CONCAT(TRIM(ISNULL(u.Barangay, '')), ', ', TRIM(ISNULL(u.City, ''))) AS location,
        FORMAT(u.CreatedDate, 'MM/dd/yyyy') AS submittedDate,
        ISNULL(u.IsMemberOfCoop, 0) AS isMemberOfCoop,
        ISNULL(u.IsUndergoTraining, 0) AS isUndergoTraining,
        ISNULL(u.IsPWD, 0) AS isPWD,
        ISNULL(u.IsActive, 1) AS isActive,
        ISNULL(u.IsVerifiedPhoneNumber, 0) AS isVerifiedPhoneNumber,
        ISNULL(u.IsVerifiedCoopMember, 0) AS isVerifiedCoopMember,
        ISNULL(u.IsVerifiedUndergoTraining, 0) AS isVerifiedUndergoTraining,
        u.Picture AS picture
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON UPPER(TRIM(CAST(u.RoleId AS varchar(36)))) = UPPER(TRIM(CAST(r.RoleId AS varchar(36))))
      WHERE UPPER(TRIM(u.KYCStatus)) = 'PENDING'
        AND UPPER(TRIM(r.RoleName)) = 'COOPMEMBER'
      ORDER BY u.CreatedDate DESC
    `);

    // 3. Fetch Verified Active Members for CoopMember
    const membersRes = await pool.request().query(`
      SELECT 
        u.UserId AS userId,
        TRIM(u.MemberCode) AS memberCode,
        TRIM(u.FullName) AS fullName,
        TRIM(u.PhoneNumber) AS phoneNumber,
        TRIM(u.Email) AS email,
        CONCAT(TRIM(ISNULL(u.Barangay, '')), ', ', TRIM(ISNULL(u.City, ''))) AS location,
        UPPER(TRIM(u.KYCStatus)) AS kycStatus,
        ISNULL(u.TotalTokenBalance, 0) AS summaryTokenBalance,
        ISNULL(u.IsMemberOfCoop, 0) AS isMemberOfCoop,
        ISNULL(u.IsUndergoTraining, 0) AS isUndergoTraining,
        ISNULL(u.IsPWD, 0) AS isPWD,
        ISNULL(u.IsActive, 1) AS isActive,
        ISNULL(u.IsVerifiedPhoneNumber, 0) AS isVerifiedPhoneNumber,
        ISNULL(u.IsVerifiedCoopMember, 0) AS isVerifiedCoopMember,
        ISNULL(u.IsVerifiedUndergoTraining, 0) AS isVerifiedUndergoTraining,
        u.Picture AS picture
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON UPPER(TRIM(CAST(u.RoleId AS varchar(36)))) = UPPER(TRIM(CAST(r.RoleId AS varchar(36))))
      WHERE UPPER(TRIM(u.KYCStatus)) = 'VERIFIED'
        AND UPPER(TRIM(r.RoleName)) = 'COOPMEMBER'
      ORDER BY u.CreatedDate DESC
    `);

    // 4. Fetch Waste Pricing Categories
    const categoriesRes = await pool.request().query(`
      SELECT 
        CategoryId AS categoryId,
        TRIM(CategoryName) AS categoryName,
        TokenMultiplierPerKg AS tokenMultiplierPerKg,
        'Active' AS status,
        FORMAT(CreatedDate, 'MM/dd/yyyy, hh:mm:ss tt') AS createdAt,
        FORMAT(LastUpdatedDate, 'MM/dd/yyyy, hh:mm:ss tt') AS updatedAt
      FROM dbo.WasteCategories
    `);

    // 5. Fetch Pending MRF Submissions (Gate B)
    const pendingMrfRes = await pool.request().query(`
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

    // 6. Calculate Total Issued Tokens Across All Verified CoopMembers
    const totalTokensRes = await pool.request().query(`
      SELECT ISNULL(SUM(u.TotalTokenBalance), 0) AS totalTokens 
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON UPPER(TRIM(CAST(u.RoleId AS varchar(36)))) = UPPER(TRIM(CAST(r.RoleId AS varchar(36))))
      WHERE UPPER(TRIM(u.KYCStatus)) = 'VERIFIED'
        AND UPPER(TRIM(r.RoleName)) = 'COOPMEMBER'
    `);

    // 7. Fetch Count of Fulfilled POS Vouchers
    const fulfilledVouchersRes = await pool.request().query(`
      SELECT 
        (
          (SELECT COUNT(*) FROM dbo.Vouchers WHERE UPPER(TRIM(Status)) IN ('REDEEMED', 'SETTLED', 'FULFILLED', 'USED'))
          +
          (SELECT COUNT(*) FROM dbo.RedemptionRequests WHERE UPPER(TRIM(Status)) IN ('FULFILLED', 'COMPLETED', 'SETTLED'))
        ) AS fulfilledPosVouchers
    `);

    return NextResponse.json({
      success: true,
      pendingApplicants: pendingRes.recordset || [],
      activeMembers: membersRes.recordset || [],
      categories: categoriesRes.recordset || [],
      pendingMrfApprovals: pendingMrfRes.recordset || [],
      totalIssuedTokens: totalTokensRes.recordset[0]?.totalTokens || 0,
      fulfilledPosVouchers: fulfilledVouchersRes.recordset[0]?.fulfilledPosVouchers || 0,
    });
  } catch (error) {
    console.error('Failed to fetch admin dashboard data:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

// POST: Handle KYC Approval/Rejection OR Adding a Waste Multiplier
export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const pool = await getDbConnection();
    const userRoleRes = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`SELECT TRIM(r.RoleName) AS roleName FROM dbo.Users u INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId WHERE u.UserId = CAST(@UserId AS uniqueidentifier)`);

    const roleName = userRoleRes.recordset[0]?.roleName;
    if (roleName !== 'CoopAdmin' && roleName !== 'Admin') {
      return NextResponse.json({ success: false, message: 'Access Denied' }, { status: 403 });
    }

    const body = await request.json();
    const { action } = body;

    // Handle Adding New Waste Multiplier
    if (action === 'ADD_MULTIPLIER' || (!action && body.categoryName)) {
      const { categoryName, tokenMultiplierPerKg } = body;

      if (!categoryName || tokenMultiplierPerKg === undefined || isNaN(Number(tokenMultiplierPerKg))) {
        return NextResponse.json({ success: false, message: 'Valid category name and numeric multiplier required.' }, { status: 400 });
      }

      await pool.request()
        .input('CategoryName', categoryName.trim())
        .input('TokenMultiplierPerKg', parseFloat(tokenMultiplierPerKg))
        .query(`
          INSERT INTO dbo.WasteCategories (CategoryId, CategoryName, TokenMultiplierPerKg, IsEligible, CreatedDate, LastUpdatedDate)
          VALUES (NEWID(), @CategoryName, @TokenMultiplierPerKg, 1, SYSDATETIME(), SYSDATETIME())
        `);

      return NextResponse.json({ success: true, message: 'Waste multiplier created successfully!' });
    }

    // Default: KYC Approval or Rejection Action
    const { userId } = body;
    if (!userId || !['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ success: false, message: 'Invalid action payload.' }, { status: 400 });
    }

    const targetStatus = action === 'APPROVE' ? 'VERIFIED' : 'REJECTED';

    await pool.request()
      .input('UserId', sql.UniqueIdentifier, userId)
      .input('Status', sql.VarChar, targetStatus)
      .query(`
        UPDATE dbo.Users
        SET KYCStatus = @Status
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

    return NextResponse.json({ success: true, newStatus: targetStatus });
  } catch (error: any) {
    console.error('Failed to process POST action:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

// PUT: Handle Member Verifications, Account Status, OR Updating Waste Multipliers
export async function PUT(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const pool = await getDbConnection();
    const userRoleRes = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`SELECT TRIM(r.RoleName) AS roleName FROM dbo.Users u INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId WHERE u.UserId = CAST(@UserId AS uniqueidentifier)`);

    const roleName = userRoleRes.recordset[0]?.roleName;
    if (roleName !== 'CoopAdmin' && roleName !== 'Admin') {
      return NextResponse.json({ success: false, message: 'Access Denied' }, { status: 403 });
    }

    const body = await request.json();
    const { action } = body;

    // Handle Updating Existing Waste Multiplier
    if (action === 'UPDATE_MULTIPLIER' || (body.categoryId && body.categoryName && body.tokenMultiplierPerKg !== undefined)) {
      const { categoryId, categoryName, tokenMultiplierPerKg } = body;

      if (!categoryId || !categoryName || isNaN(Number(tokenMultiplierPerKg))) {
        return NextResponse.json({ success: false, message: 'Category ID, name, and valid multiplier required.' }, { status: 400 });
      }

      await pool.request()
        .input('CategoryId', sql.UniqueIdentifier, categoryId)
        .input('CategoryName', categoryName.trim())
        .input('TokenMultiplierPerKg', parseFloat(tokenMultiplierPerKg))
        .query(`
          UPDATE dbo.WasteCategories 
          SET CategoryName = @CategoryName, 
              TokenMultiplierPerKg = @TokenMultiplierPerKg, 
              LastUpdatedDate = SYSDATETIME()
          WHERE CategoryId = CAST(@CategoryId AS uniqueidentifier)
        `);

      return NextResponse.json({ success: true, message: 'Waste multiplier updated successfully!' });
    }

    // Default: Member Account Status and Verification Flags Update
    const { userId, isActive, isVerifiedPhoneNumber, isVerifiedCoopMember, isVerifiedUndergoTraining } = body;

    if (!userId) {
      return NextResponse.json({ success: false, message: 'User ID is required.' }, { status: 400 });
    }

    await pool.request()
      .input('UserId', sql.UniqueIdentifier, userId)
      .input('IsActive', sql.Bit, isActive !== undefined ? (isActive ? 1 : 0) : 1)
      .input('IsVerifiedPhoneNumber', sql.Bit, isVerifiedPhoneNumber ? 1 : 0)
      .input('IsVerifiedCoopMember', sql.Bit, isVerifiedCoopMember ? 1 : 0)
      .input('IsVerifiedUndergoTraining', sql.Bit, isVerifiedUndergoTraining ? 1 : 0)
      .query(`
        UPDATE dbo.Users
        SET IsActive = @IsActive,
            IsVerifiedPhoneNumber = @IsVerifiedPhoneNumber,
            IsVerifiedCoopMember = @IsVerifiedCoopMember,
            IsVerifiedUndergoTraining = @IsVerifiedUndergoTraining
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

    return NextResponse.json({ success: true, message: 'Member records updated successfully.' });
  } catch (error: any) {
    console.error('Failed to process PUT action:', error);
    return NextResponse.json({ success: false, message: error.message || 'Internal Server Error' }, { status: 500 });
  }
}