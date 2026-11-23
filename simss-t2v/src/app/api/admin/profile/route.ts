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
    const result = await pool.request()
      .input('UserId', sql.UniqueIdentifier, session.userId)
      .query(`
        SELECT 
          u.UserId AS userId,
          TRIM(u.MemberCode) AS memberCode,
          TRIM(u.FullName) AS fullName,
          TRIM(u.Email) AS email,
          TRIM(u.PhoneNumber) AS phoneNumber,
          u.Picture AS picture,
          TRIM(r.RoleName) AS roleName
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const admin = result.recordset[0];
    if (!admin) {
      return NextResponse.json({ success: false, message: 'Administrator not found' }, { status: 404 });
    }

    // Strict Role-Based Access Control Guard
    if (admin.roleName !== 'CoopAdmin') {
      return NextResponse.json({ success: false, message: 'Access Denied: Requires CoopAdmin role' }, { status: 403 });
    }

    return NextResponse.json({ success: true, user: admin });
  } catch (error) {
    console.error('Failed to fetch admin profile:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}