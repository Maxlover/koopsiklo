/**
 * Validation rules shared by the registration form and its API route.
 *
 * Both sides import this file so the form gives feedback against the same rules
 * the route enforces. The route is still the authority — the client copy is for
 * feedback only and must never be treated as a security control.
 */

/** Whole request body, data URL included. */
export const MAX_JSON_BYTES = 5 * 1024 * 1024;

/** Decoded photo size, matching the "max 3MB" label on the form. */
export const MAX_PICTURE_BYTES = 3 * 1024 * 1024;

export const ALLOWED_SEX = new Set([
  'Male',
  'Female',
  'Non-binary',
  'Transgender',
  'Intersex',
  'Prefer not to say',
  'Other'
]);

export const ALLOWED_CIVIL_STATUS = new Set(['Single', 'Married', 'Widowed', 'Separated']);

/** Philippine mobile number: 09XXXXXXXXX or +639XXXXXXXXX. */
export const PHONE_PATTERN = /^(?:\+63|0)9\d{9}$/;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** JPG/JPEG data URL only — no PNG, no bare base64. */
export const PICTURE_PATTERN = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/;

export const PIN_PATTERN = /^\d{4}$/;

/** Column lengths from dbo.Users, so over-long input is truncated not rejected. */
export const MAX_LENGTHS = {
  firstName: 100,
  lastName: 100,
  middleName: 100,
  fullName: 150,
  email: 100,
  phoneNumber: 20,
  barangayCode: 50,
  guardianName: 150,
  guardianContact: 30,
  guardianRelationship: 50,
  sex: 20,
  civilStatus: 30,
} as const;
