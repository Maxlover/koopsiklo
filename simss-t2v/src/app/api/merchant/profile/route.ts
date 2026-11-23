import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export async function GET() {
  try {
    const session = await getSession();
    const userId = session?.userId;

    if (!userId) {
      return NextResponse.json({ success: false, message: 'No active session.' }, { status: 401 });
    }

    const pool = await getDbConnection();
    const result = await pool.request()
      .input('UserId', userId)
      .query(`
        SELECT u.FullName, u.Email, r.RoleName 
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON u.RoleId = r.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const user = result.recordset[0];
    if (!user || user.RoleName !== 'VoucherSettlementOfficer') {
      return NextResponse.json({ success: false, message: 'Access Denied.' }, { status: 403 });
    }

    return NextResponse.json({
      success: true,
      user: {
        fullName: user.FullName,
        email: user.Email,
        roleName: user.RoleName,
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, message: 'Server error' }, { status: 500 });
  }
}