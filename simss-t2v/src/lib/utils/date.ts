/** Fine for UI arithmetic. Never use this for database or ledger comparisons. */
export function calculateAge(dateOfBirth: string, currentDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || !currentDate) return null;

  const [year, month, day] = dateOfBirth.split('-').map(Number);
  const [currentYear, currentMonth, currentDay] = currentDate.split('-').map(Number);
  const daysInBirthMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  if (
    !year ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInBirthMonth ||
    dateOfBirth > currentDate
  ) {
    return null;
  }

  let age = currentYear - year;
  if (currentMonth < month || (currentMonth === month && currentDay < day)) age--;
  return age;
}

export type ParsedBirthDate = { date: Date; age: number };

/**
 * Parses a yyyy-mm-dd string on the server.
 *
 * Built from Date.UTC parts and then read back, so a date the calendar does not
 * have (2026-02-30) fails here rather than silently rolling to 2 March.
 */
export function parseBirthDate(value: string): ParsedBirthDate | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  const currentUtcDate = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (date.getTime() > currentUtcDate) return null;

  let age = today.getUTCFullYear() - year;
  if (today.getUTCMonth() < month - 1 || (today.getUTCMonth() === month - 1 && today.getUTCDate() < day)) {
    age--;
  }

  return { date, age };
}

/** Local yyyy-mm-dd for the browser, for max/date input bounds. */
export function todayLocalIsoDate(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}
