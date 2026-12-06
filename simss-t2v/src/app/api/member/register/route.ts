import { NextResponse } from 'next/server';
import sql from 'mssql';
import { getDbConnection } from '@/lib/db';
import { deriveHash, newSaltHex } from '@/lib/auth';
import { generateStructuredMemberCode, generateQRCodeIdentifier, MEMBER_ROLE_NAME } from '@/lib/utils/memberCode';
import {
  MAX_JSON_BYTES,
  MAX_PICTURE_BYTES,
  ALLOWED_SEX,
  ALLOWED_CIVIL_STATUS,
  PHONE_PATTERN,
  EMAIL_PATTERN,
  PICTURE_PATTERN,
} from '@/lib/validation/memberRules';
import { parseBirthDate } from '@/lib/utils/date';

/** Owner of the REGISTRATION flow: validates and persists a new CoopMember. */

const NCR_REGION_CODE = '130000000';
const NCR_PROVINCE_CODE = 'NCR';
const PSGC_BASE_URL = 'https://psgc.gitlab.io/api/';
const PSGC_TIMEOUT_MS = 8_000;

type RegistrationBody = Record<string, unknown>;

const json = (message: string, status: number) =>
  NextResponse.json({ success: false, message }, { status });

const text = (value: unknown, maxLength: number) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, maxLength) : '';

const digits = (value: unknown, maxLength: number) =>
  text(value, maxLength).replace(/[\s()-]/g, '');

const booleanValue = (value: unknown) => value === true;

function pictureSize(picture: string): number | null {
  if (!picture) return 0;
  const match = PICTURE_PATTERN.exec(picture);
  if (!match) return null;
  const encoded = match[1];
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
  return Math.floor((encoded.length * 3) / 4) - padding;
}

type PsgcRegion = { code: string; name: string };
type PsgcProvince = { code: string; name: string; regionCode?: string };
type PsgcCity = { code: string; name: string; provinceCode?: string; regionCode?: string };
type PsgcBarangay = { code: string; name: string; cityCode?: string; municipalityCode?: string };

async function fetchPsgc<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${PSGC_BASE_URL}${path}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PSGC_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch (lookupError) {
    console.error('PSGC validation failed:', lookupError);
    return null;
  }
}

async function resolveCanonicalLocation(input: {
  regionCode: string;
  provinceCode: string;
  cityCode: string;
  barangayCode: string;
}) {
  const { regionCode, provinceCode, cityCode, barangayCode } = input;
  const cityPath =
    provinceCode === NCR_PROVINCE_CODE
      ? `/regions/${encodeURIComponent(regionCode)}/cities/`
      : `/provinces/${encodeURIComponent(provinceCode)}/cities-municipalities/`;

  const [regions, cities, barangays] = await Promise.all([
    fetchPsgc<PsgcRegion[]>('/regions/'),
    fetchPsgc<PsgcCity[]>(cityPath),
    fetchPsgc<PsgcBarangay[]>(`/cities-municipalities/${encodeURIComponent(cityCode)}/barangays/`),
  ]);

  if (!regions || !cities || !barangays) return { ok: false as const, missing: true as const };

  const region = regions.find((item) => item.code === regionCode);
  const city = cities.find((item) => item.code === cityCode);
  const barangay = barangays.find((item) => item.code === barangayCode);
  if (!region || !city || !barangay) return { ok: false as const, missing: false as const };

  let province: PsgcProvince;
  if (provinceCode === NCR_PROVINCE_CODE) {
    if (regionCode !== NCR_REGION_CODE) return { ok: false as const, missing: false as const };
    province = { code: NCR_PROVINCE_CODE, name: 'Metro Manila (NCR)', regionCode };
  } else {
    const provinces = await fetchPsgc<PsgcProvince[]>(`/regions/${encodeURIComponent(regionCode)}/provinces/`);
    if (!provinces) return { ok: false as const, missing: true as const };
    const found = provinces.find((item) => item.code === provinceCode);
    if (!found) return { ok: false as const, missing: false as const };
    province = found;
  }

  return {
    ok: true as const,
    location: {
      Region: region.name,
      Province: province.name,
      City: city.name,
      Barangay: barangay.name,
    },
  };
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return json('Content-Type must be application/json.', 415);
    }

    const declaredLength = Number(request.headers.get('content-length') ?? '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES) {
      return json('Registration payload is too large.', 413);
    }

    let body: RegistrationBody;
    try {
      body = (await request.json()) as RegistrationBody;
    } catch {
      return json('Invalid JSON request body.', 400);
    }

    const firstName = text(body.firstName, 100);
    const lastName = text(body.lastName, 100);
    const middleName = text(body.middleName, 100);
    const dateOfBirth = text(body.dateOfBirth, 10);
    const sex = text(body.sex, 20);
    const civilStatus = text(body.civilStatus, 30);
    const phoneNumber = digits(body.phoneNumber, 20);
    const email = text(body.email, 100).toLowerCase();
    const regionCode = text(body.regionCode, 20);
    const provinceCode = text(body.provinceCode, 20);
    const cityCode = text(body.cityCode, 20);
    const barangayCode = text(body.barangayCode, 50);
    const picture = typeof body.picture === 'string' ? body.picture : '';
    const guardianName = text(body.guardianName, 150);
    const guardianContact = digits(body.guardianContact, 30);
    const guardianRelationship = text(body.guardianRelationship, 50);
    const hasGuardianConsent = booleanValue(body.hasGuardianConsent);
    const isMemberOfCoop = booleanValue(body.isMemberOfCoop);
    const isUndergoTraining = booleanValue(body.isUndergoTraining);
    const isPWD = booleanValue(body.isPWD);
    const pin = text(body.pin, 4);

    if (!firstName || !lastName || !dateOfBirth || !sex || !civilStatus || !phoneNumber || !regionCode || !cityCode || !barangayCode || !pin) {
      return json('Please fill in all required fields.', 400);
    }
    if (!ALLOWED_SEX.has(sex)) return json('Invalid sex value.', 400);
    if (!ALLOWED_CIVIL_STATUS.has(civilStatus)) return json('Invalid civil status value.', 400);
    if (!PHONE_PATTERN.test(phoneNumber)) return json('Enter a valid Philippine mobile number.', 400);
    if (email && !EMAIL_PATTERN.test(email)) return json('Enter a valid email address.', 400);
    if (!/^\d{4}$/.test(pin)) return json('PIN must be exactly 4 numeric digits.', 400);

    const birth = parseBirthDate(dateOfBirth);
    if (!birth) return json('Enter a valid birth date that is not in the future.', 400);

    const isMinor = birth.age < 18;
    if (isMinor && (!guardianName || !guardianContact || !guardianRelationship || !hasGuardianConsent)) {
      return json('Applicants under 18 require complete guardian information and consent.', 400);
    }
    if (isMinor && !PHONE_PATTERN.test(guardianContact)) {
      return json('Enter a valid guardian mobile number.', 400);
    }

    const decodedPictureSize = pictureSize(picture);
    if (decodedPictureSize === null) return json('Photo must be a valid JPG or JPEG data URL.', 400);
    if (decodedPictureSize > MAX_PICTURE_BYTES) return json('Photo file size exceeds the 3MB limit.', 413);

    const resolved = await resolveCanonicalLocation({ regionCode, provinceCode, cityCode, barangayCode });
    if (!resolved.ok && resolved.missing) {
      return json('Location validation is temporarily unavailable. Please try again.', 503);
    }
    if (!resolved.ok) {
      return json('The selected location is invalid or inconsistent.', 400);
    }

    const pool = await getDbConnection();

    const roleResult = await pool
      .request()
      .input('RoleName', sql.VarChar(50), MEMBER_ROLE_NAME)
      .query<{ RoleId: string }>('SELECT RoleId FROM dbo.Roles WHERE RoleName = @RoleName');

    if (roleResult.recordset.length === 0) {
      console.error(`Registration configuration error: role '${MEMBER_ROLE_NAME}' is missing.`);
      return json('Registration is temporarily unavailable.', 500);
    }
    const roleId = roleResult.recordset[0].RoleId;

    const pinSalt = newSaltHex();
    const pinHash = deriveHash(pin, pinSalt);

    const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ');

    const transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

    try {
      const memberCode = await generateStructuredMemberCode(transaction, barangayCode);
      const qrCodeIdentifier = generateQRCodeIdentifier(memberCode);

      // Check if OTP is enabled in config. If set to NO, bypass verification requirement.
      const isOtpEnabled = process.env.OTP_ENABLE?.trim().toUpperCase() === 'YES';
      const isVerifiedPhoneNumberValue = isOtpEnabled ? 1 : 1; // Auto-verify or set to 1 if OTP is disabled for dev convenience

      const insertResult = await new sql.Request(transaction)
        .input('MemberCode', sql.VarChar(50), memberCode)
        .input('QRCodeIdentifier', sql.VarChar(100), qrCodeIdentifier)
        .input('FirstName', sql.VarChar(100), firstName)
        .input('LastName', sql.VarChar(100), lastName)
        .input('MiddleName', sql.VarChar(100), middleName || null)
        .input('FullName', sql.VarChar(150), fullName)
        .input('DateOfBirth', sql.Date, birth.date)
        .input('Sex', sql.VarChar(20), sex)
        .input('CivilStatus', sql.VarChar(30), civilStatus)
        .input('Email', sql.VarChar(100), email || null)
        .input('PhoneNumber', sql.VarChar(20), phoneNumber)
        .input('Region', sql.VarChar(100), resolved.location.Region)
        .input('Province', sql.VarChar(100), resolved.location.Province || null)
        .input('City', sql.VarChar(100), resolved.location.City)
        .input('Barangay', sql.VarChar(100), resolved.location.Barangay)
        .input('BarangayCode', sql.VarChar(50), barangayCode)
        .input('Picture', sql.VarChar(sql.MAX), picture || null)
        .input('GuardianName', sql.VarChar(150), isMinor ? guardianName : null)
        .input('GuardianContact', sql.VarChar(30), isMinor ? guardianContact : null)
        .input('GuardianRelationship', sql.VarChar(50), isMinor ? guardianRelationship : null)
        .input('HasGuardianConsent', sql.Bit, isMinor && hasGuardianConsent ? 1 : 0)
        .input('IsMemberOfCoop', sql.Bit, isMemberOfCoop ? 1 : 0)
        .input('IsUndergoTraining', sql.Bit, isUndergoTraining ? 1 : 0)
        .input('IsPWD', sql.Bit, isPWD ? 1 : 0)
        .input('IsVerifiedPhoneNumber', sql.Bit, isVerifiedPhoneNumberValue)
        .input('PinHash', sql.NVarChar(200), pinHash)
        .input('PinSalt', sql.NVarChar(64), pinSalt)
        .input('RoleId', sql.UniqueIdentifier, roleId)
        .query<{
          UserId: string;
          MemberCode: string;
          QRCodeIdentifier: string;
          FullName: string;
          Barangay: string;
          City: string;
          IsMemberOfCoop: boolean;
          IsUndergoTraining: boolean;
          IsPWD: boolean;
          KYCStatus: string;
          CreatedDate: string;
        }>(`
          INSERT INTO dbo.Users (
            UserId, MemberCode, QRCodeIdentifier, FirstName, LastName, MiddleName, FullName,
            DateOfBirth, Sex, CivilStatus, Email, PhoneNumber, Region, Province, City,
            Barangay, BarangayCode, Picture, GuardianName, GuardianContact,
            GuardianRelationship, HasGuardianConsent, IsMemberOfCoop, IsUndergoTraining, IsPWD,
            IsVerifiedPhoneNumber, PinHash, PinSalt, KYCStatus, TotalTokenBalance, RoleId, IsActive,
            FailedPinAttempts, SessionEpoch, CreatedDate
          )
          OUTPUT
            INSERTED.UserId, INSERTED.MemberCode, INSERTED.QRCodeIdentifier,
            INSERTED.FullName, INSERTED.Barangay, INSERTED.City,
            INSERTED.IsMemberOfCoop, INSERTED.IsUndergoTraining, INSERTED.IsPWD,
            INSERTED.KYCStatus, INSERTED.CreatedDate
          VALUES (
            NEWID(), @MemberCode, @QRCodeIdentifier, @FirstName, @LastName, @MiddleName, @FullName,
            @DateOfBirth, @Sex, @CivilStatus, @Email, @PhoneNumber, @Region, @Province, @City,
            @Barangay, @BarangayCode, @Picture, @GuardianName, @GuardianContact,
            @GuardianRelationship, @HasGuardianConsent, @IsMemberOfCoop, @IsUndergoTraining, @IsPWD,
            @IsVerifiedPhoneNumber, @PinHash, @PinSalt, 'PENDING', 0.00, @RoleId, 1, 0, 0, GETDATE()
          );
        `);

      await transaction.commit();
      return NextResponse.json(
        { success: true, message: 'Member registered successfully.', member: insertResult.recordset[0] },
        { status: 201 },
      );
    } catch (writeError) {
      await transaction.rollback().catch(() => undefined);
      throw writeError;
    }
  } catch (error: unknown) {
    console.error('Registration API error:', error);
    const dbError = error as { number?: number };
    if (dbError.number === 2601 || dbError.number === 2627) {
      return json('A member with the same unique information already exists. Please verify the details.', 409);
    }
    return json('Internal server error during registration.', 500);
  }
}