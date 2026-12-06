import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { getDbConnection } from '@/lib/db';

export async function GET() {
  try {
    const session = await getSession();
    const pool = await getDbConnection();

    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized session.' }, { status: 401 });
    }

    const result = await pool.request()
      .input('UserId', session.userId)
      .query(`
        SELECT 
          UserId AS userId,
          TRIM(MemberCode) AS memberCode,
          TRIM(FullName) AS fullName,
          ISNULL(TotalTokenBalance, 0) AS totalTokenBalance,
          ISNULL(IsVerifiedCoopMember, 0) AS isVerifiedCoopMember
        FROM dbo.Users
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

    if (result.recordset.length === 0) {
      return NextResponse.json({ success: false, message: 'Member not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      member: result.recordset[0],
    });
  } catch (error) {
    console.error('Failed to load session info:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}