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
          u.Picture AS picture,
          TRIM(r.RoleName) AS roleName,
          CASE WHEN u.PinHash IS NOT NULL THEN 1 ELSE 0 END AS hasPin,
          CASE WHEN u.PasswordHash IS NOT NULL THEN 1 ELSE 0 END AS hasPassword
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
        WHERE u.UserId = CAST(@UserId AS uniqueidentifier)
      `);

    const user = result.recordset[0];
    if (!user) {
      return NextResponse.json({ success: false, message: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ 
      success: true, 
      user: {
        ...user,
        hasPin: Boolean(user.hasPin),
        hasPassword: Boolean(user.hasPassword)
      } 
    });
  } catch (error) {
    console.error('Failed to fetch session user:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}