import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { getSession } from '@/lib/session';
import { deriveHash, newSaltHex, verifyHash } from '@/lib/auth';

function buildFullName(lastName: string, firstName: string, middleName: string | null): string {
  const cleanFirst = firstName.trim();
  const cleanMiddle = middleName?.trim() || '';
  const cleanLast = lastName.trim();
  return [cleanFirst, cleanMiddle, cleanLast].filter(Boolean).join(' ');
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { profile, picture, pin, currentPin, password, currentPassword } = body;

    const pool = await getDbConnection();
    const requestSql = pool.request().input('UserId', sql.UniqueIdentifier, session.userId);

    // 0. Profile Info Update (only if not yet verified or status is Pending)
    if (profile !== undefined) {
      const statusRes = await pool
        .request()
        .input('UserId', sql.UniqueIdentifier, session.userId)
        .query(`
          SELECT
            TRIM(PhoneNumber) AS PhoneNumber,
            Status,
            IsVerified
          FROM dbo.Users
          WHERE UserId = CAST(@UserId AS uniqueidentifier)
        `);

      const currentUser = statusRes.recordset[0];
      if (!currentUser) {
        return NextResponse.json({ success: false, message: 'User not found.' }, { status: 404 });
      }

      const statusText = String(currentUser.Status ?? '').trim().toLowerCase();
      const isVerified = Boolean(currentUser.IsVerified);
      const canEditProfile = !isVerified || statusText === 'pending';

      if (!canEditProfile) {
        return NextResponse.json(
          {
            success: false,
            message: 'Profile details can no longer be edited once verified.',
          },
          { status: 403 }
        );
      }

      const lastName = typeof profile?.lastName === 'string' ? profile.lastName.trim() : '';
      const firstName = typeof profile?.firstName === 'string' ? profile.firstName.trim() : '';
      const middleName =
        typeof profile?.middleName === 'string' && profile.middleName.trim()
          ? profile.middleName.trim()
          : null;
      const email =
        typeof profile?.email === 'string' && profile.email.trim() ? profile.email.trim() : null;
      const phoneNumber =
        typeof profile?.phoneNumber === 'string' && profile.phoneNumber.trim()
          ? profile.phoneNumber.trim()
          : null;

      if (!lastName || !firstName) {
        return NextResponse.json(
          { success: false, message: 'Last name and first name are required.' },
          { status: 400 }
        );
      }

      const fullName = buildFullName(lastName, firstName, middleName);
      const oldPhone = currentUser.PhoneNumber ?? null;
      const phoneChanged = (oldPhone || null) !== (phoneNumber || null);

      await pool
        .request()
        .input('UserId', sql.UniqueIdentifier, session.userId)
        .input('LastName', sql.VarChar(100), lastName)
        .input('FirstName', sql.VarChar(100), firstName)
        .input('MiddleName', sql.VarChar(100), middleName)
        .input('FullName', sql.VarChar(150), fullName)
        .input('Email', sql.VarChar(100), email)
        .input('PhoneNumber', sql.VarChar(20), phoneNumber)
        .input('PhoneChanged', sql.Bit, phoneChanged ? 1 : 0)
        .query(`
          UPDATE dbo.Users
          SET
            LastName = @LastName,
            FirstName = @FirstName,
            MiddleName = @MiddleName,
            FullName = @FullName,
            Email = @Email,
            PhoneNumber = @PhoneNumber,
            IsVerifiedPhoneNumber = CASE WHEN @PhoneChanged = 1 THEN 0 ELSE IsVerifiedPhoneNumber END
          WHERE UserId = CAST(@UserId AS uniqueidentifier)
        `);

      return NextResponse.json({ success: true, message: 'Profile updated successfully.' });
    }

    // 1. Picture Update
    if (picture !== undefined) {
      requestSql.input('Picture', sql.VarChar(sql.MAX), picture || null);
      await requestSql.query(`
        UPDATE dbo.Users 
        SET Picture = @Picture 
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);
      return NextResponse.json({ success: true, message: 'Picture updated successfully.' });
    }

    // 2. PIN Update with Current PIN Verification
    if (pin !== undefined) {
      if (!/^\d{4}$/.test(pin)) {
        return NextResponse.json({ success: false, message: 'New PIN must be exactly 4 digits.' }, { status: 400 });
      }

      const userResult = await requestSql.query(`
        SELECT PinHash, PinSalt 
        FROM dbo.Users 
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

      const dbUser = userResult.recordset[0];
      const hasExistingPin = Boolean(dbUser?.PinHash && dbUser?.PinSalt);

      if (hasExistingPin) {
        if (!currentPin || !/^\d{4}$/.test(currentPin)) {
          return NextResponse.json({ success: false, message: 'Current 4-digit PIN is required.' }, { status: 400 });
        }
        const isCurrentValid = verifyHash(currentPin, dbUser.PinSalt, dbUser.PinHash);
        if (!isCurrentValid) {
          return NextResponse.json({ success: false, message: 'Incorrect current PIN.' }, { status: 400 });
        }
      }

      const pinSalt = newSaltHex();
      const pinHash = deriveHash(pin, pinSalt);

      const updateReq = pool.request()
        .input('UserId', sql.UniqueIdentifier, session.userId)
        .input('Pin', sql.VarChar(4), pin)
        .input('PinHash', sql.NVarChar(200), pinHash)
        .input('PinSalt', sql.NVarChar(64), pinSalt);

      await updateReq.query(`
        UPDATE dbo.Users 
        SET Pin = @Pin, PinHash = @PinHash, PinSalt = @PinSalt, FailedPinAttempts = 0, LockedUntil = NULL
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

      return NextResponse.json({ 
        success: true, 
        message: hasExistingPin ? 'PIN updated successfully.' : 'PIN created successfully.' 
      });
    }

    // 3. Password Update with Current Password Verification
    if (password !== undefined) {
      if (typeof password !== 'string' || password.length < 6) {
        return NextResponse.json({ success: false, message: 'Password must be at least 6 characters.' }, { status: 400 });
      }

      const userResult = await requestSql.query(`
        SELECT PasswordHash, PasswordSalt 
        FROM dbo.Users 
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

      const dbUser = userResult.recordset[0];
      const hasExistingPassword = Boolean(dbUser?.PasswordHash && dbUser?.PasswordSalt);

      if (hasExistingPassword) {
        if (!currentPassword) {
          return NextResponse.json({ success: false, message: 'Current password is required.' }, { status: 400 });
        }
        const isCurrentValid = verifyHash(currentPassword, dbUser.PasswordSalt, dbUser.PasswordHash);
        if (!isCurrentValid) {
          return NextResponse.json({ success: false, message: 'Incorrect current password.' }, { status: 400 });
        }
      }

      const passwordSalt = newSaltHex();
      const passwordHash = deriveHash(password, passwordSalt);

      const updateReq = pool.request()
        .input('UserId', sql.UniqueIdentifier, session.userId)
        .input('PasswordHash', sql.NVarChar(200), passwordHash)
        .input('PasswordSalt', sql.NVarChar(64), passwordSalt);

      await updateReq.query(`
        UPDATE dbo.Users 
        SET PasswordHash = @PasswordHash, PasswordSalt = @PasswordSalt
        WHERE UserId = CAST(@UserId AS uniqueidentifier)
      `);

      return NextResponse.json({ 
        success: true, 
        message: hasExistingPassword ? 'Password updated successfully.' : 'Password created successfully.' 
      });
    }

    return NextResponse.json({ success: false, message: 'No valid fields provided for update.' }, { status: 400 });
  } catch (error) {
    console.error('Profile update error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}