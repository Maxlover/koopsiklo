import { NextResponse } from 'next/server';
import { getDbConnection } from '@/lib/db';
import { setSessionCookie } from '@/lib/session';
import { verifyHash } from '@/lib/auth';

export async function POST(request: Request) {
  try {
    const { identifier, password, pin } = await request.json();
    const inputCredentials = (password || pin || '').toString().trim();
    const inputIdentifier = (identifier || '').toString().trim();

    if (!inputIdentifier || !inputCredentials) {
      return NextResponse.json(
        { success: false, message: 'Please provide valid login credentials.' },
        { status: 400 }
      );
    }

    const pool = await getDbConnection();

    // Fetch user details including authentication salts/hashes and RoleName
    const userResult = await pool.request()
      .input('Identifier', inputIdentifier)
      .query(`
        SELECT 
          u.UserId, 
          u.Email, 
          u.MemberCode,
          u.PhoneNumber,
          u.PasswordHash,
          u.PasswordSalt,
          u.PinHash,
          u.PinSalt,
          ISNULL(u.SessionEpoch, 0) AS SessionEpoch,
          ISNULL(u.IsActive, 1) AS IsActive,
          r.RoleName 
        FROM dbo.Users u
        INNER JOIN dbo.Roles r ON u.RoleId = r.RoleId
        WHERE u.Email = @Identifier 
           OR u.MemberCode = @Identifier 
           OR u.PhoneNumber = @Identifier
           OR REPLACE(REPLACE(REPLACE(u.PhoneNumber, ' ', ''), '-', ''), '+', '') 
              = REPLACE(REPLACE(REPLACE(@Identifier, ' ', ''), '-', ''), '+', '')
      `);

    if (userResult.recordset.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Account not found or invalid credentials.' },
        { status: 401 }
      );
    }

    const user = userResult.recordset[0];

    if (!user.IsActive) {
      return NextResponse.json(
        { success: false, message: 'Account is deactivated.' },
        { status: 403 }
      );
    }

    let isAuthenticated = false;

    // 1. Check Password verification if input is a password (>= 6 chars) and user has password configured
    if (inputCredentials.length >= 6 && user.PasswordHash && user.PasswordSalt) {
      isAuthenticated = verifyHash(inputCredentials, user.PasswordSalt, user.PasswordHash);
    }

    // 2. Check 4-Digit PIN verification if password check didn't match and input is 4 digits
    if (!isAuthenticated && /^\d{4}$/.test(inputCredentials) && user.PinHash && user.PinSalt) {
      isAuthenticated = verifyHash(inputCredentials, user.PinSalt, user.PinHash);
    }

    if (!isAuthenticated) {
      return NextResponse.json(
        { success: false, message: 'Invalid password or PIN.' },
        { status: 401 }
      );
    }

    // Issue signed session cookie via session.ts
    await setSessionCookie({
      userId: user.UserId,
      epoch: Number(user.SessionEpoch),
    });

    // Map role to target portal
    let redirectUrl = '/member/portal';
    const role = (user.RoleName || '').toLowerCase();

    if (role.includes('admin')) {
      redirectUrl = '/admin/dashboard';
    } else if (role.includes('inspector')) {
      redirectUrl = '/inspector/scanner';
    } else if (role.includes('inventorymanager')) {
      redirectUrl = '/merchant/inventory';
    } else if (role.includes('voucher') || role.includes('settlementofficer')) {
      redirectUrl = '/merchant/vouchers';
    } else if (role.includes('waste') || role.includes('buyer')) {
      redirectUrl = '/logistics';
    } else {
      redirectUrl = '/member/portal';
    }

    return NextResponse.json({ success: true, redirectUrl });

  } catch (error: any) {
    console.error('Universal Login Error:', error);
    return NextResponse.json(
      { success: false, message: 'Internal server login error: ' + error.message },
      { status: 500 }
    );
  }
}