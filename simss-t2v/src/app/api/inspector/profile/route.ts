import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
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
          r.RoleName AS roleName
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const inspector = result.recordset[0];
    if (!inspector) {
      return NextResponse.json({ success: false, message: 'Inspector not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, inspector });
  } catch (error) {
    console.error('Failed to fetch inspector profile:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}