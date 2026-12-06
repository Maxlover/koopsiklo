import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';

export type InspectorProfile = {
  UserId: string;
  MemberCode: string;
  FullName: string;
  Email: string | null;
  PhoneNumber: string | null;
  Picture: string | null;
  RoleName: string;
};

export async function getCurrentInspector(): Promise<InspectorProfile | null> {
  const session = await getSession();
  if (!session) return null;

  // 1. Runtime inspection: See what value session.userId actually holds in your terminal console
  console.log('getCurrentInspector -> session.userId:', session.userId);

  const pool = await getDbConnection();
  const result = await pool
    .request()
    .input('UserId', session.userId)
    .query<InspectorProfile>(`
      SELECT u.UserId, u.MemberCode, u.FullName, u.Email, u.PhoneNumber, u.Picture, r.RoleName
      FROM dbo.Users u
      INNER JOIN dbo.Roles r ON r.RoleId = u.RoleId
      WHERE u.UserId = @UserId AND u.IsActive = 1
    `);

  return result.recordset[0] ?? null;
}