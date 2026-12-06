/** Request and response shapes for the member registration flow. */

export type RegistrationFormData = {
  firstName: string;
  lastName: string;
  middleName: string;
  dateOfBirth: string;
  sex: string;
  civilStatus: string;
  phoneNumber: string;
  email: string;

  region: string;
  province: string;
  city: string;
  barangay: string;

  regionCode: string;
  provinceCode: string;
  cityCode: string;
  barangayCode: string;

  picture: string;

  guardianName: string;
  guardianContact: string;
  guardianRelationship: string;
  hasGuardianConsent: boolean;

  isMemberOfCoop: boolean;
  isUndergoTraining: boolean;
  isPWD: boolean;

  pin: string;
};

/** The subset of dbo.Users echoed back after a successful registration. */
export type RegisteredMember = {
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
};

export type RegisterMemberResponse = {
  success: boolean;
  message: string;
  member?: RegisteredMember;
};

/** Blank form. Location fields start empty — no hard-coded defaults. */
export function createEmptyRegistrationForm(): RegistrationFormData {
  return {
    firstName: '',
    lastName: '',
    middleName: '',
    dateOfBirth: '',
    sex: '',
    civilStatus: '',
    phoneNumber: '',
    email: '',

    region: '',
    province: '',
    city: '',
    barangay: '',

    regionCode: '',
    provinceCode: '',
    cityCode: '',
    barangayCode: '',

    picture: '',

    guardianName: '',
    guardianContact: '',
    guardianRelationship: '',
    hasGuardianConsent: false,

    isMemberOfCoop: false,
    isUndergoTraining: false,
    isPWD: false,

    pin: '',
  };
}