export const BYFOOD_TIMEZONE = 'Asia/Tokyo';
const DATE_LOCALE = 'en-US';

export interface CalendarDateInfo {
  year: number;
  /** 1-indexed calendar month (1 = January, 12 = December) */
  month: number;
  day: number;
  /** Signed month offset relative to today in `Asia/Tokyo` (0 = current month, 1 = next month) */
  monthIndex: number;
  /** Button label format matching byFood's "MMM D" (e.g. "Dec 17") */
  label: string;
  /** Calendar header format matching byFood's "MMMM YYYY" (e.g. "December 2026") */
  monthYear: string;
  /** Booking summary date format matching byFood's "MMMM D YYYY" (e.g. "December 19 2026") */
  summaryDate: string;
}

function getDatePartsInTimeZone(date: Date, timeZone = BYFOOD_TIMEZONE) {
  const parts = new Intl.DateTimeFormat(DATE_LOCALE, {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);

  return { year, month, day };
}

function formatLongMonth(year: number, month: number, day: number): string {
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    timeZone: 'UTC',
    month: 'long',
  }).format(utcNoon);
}

function buildCalendarDateInfo(
  year: number,
  month: number,
  day: number,
  monthIndex: number,
): CalendarDateInfo {
  // Use noon UTC for the calendar Y-M-D so formatting with timeZone: 'UTC' never shifts day boundaries
  const utcNoon = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const monthName = formatLongMonth(year, month, day);

  return {
    year,
    month,
    day,
    monthIndex,
    label: new Intl.DateTimeFormat(DATE_LOCALE, {
      timeZone: 'UTC',
      month: 'short',
      day: 'numeric',
    }).format(utcNoon),
    monthYear: new Intl.DateTimeFormat(DATE_LOCALE, {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    }).format(utcNoon),
    summaryDate: `${monthName} ${day} ${year}`,
  };
}

/**
 * Build a RegExp matching byFood's booking summary date format in either unpadded
 * ("January 5 2027") or zero-padded ("January 05 2027") day representation.
 */
export function buildSummaryDatePattern(date: CalendarDateInfo): RegExp {
  const monthName = formatLongMonth(date.year, date.month, date.day);
  const dayPattern = date.day < 10 ? `0?${date.day}` : String(date.day);
  return new RegExp(`^${monthName} ${dayPattern} ${date.year}$`);
}

export function getTodayDate(referenceDate = new Date()): CalendarDateInfo {
  const { year, month, day } = getDatePartsInTimeZone(referenceDate);
  return buildCalendarDateInfo(year, month, day, 0);
}

export function getFutureDate(daysAhead = 2, referenceDate = new Date()): CalendarDateInfo {
  const today = getDatePartsInTimeZone(referenceDate);
  const targetUtc = new Date(Date.UTC(today.year, today.month - 1, today.day + daysAhead, 12, 0, 0));

  const year = targetUtc.getUTCFullYear();
  const month = targetUtc.getUTCMonth() + 1;
  const day = targetUtc.getUTCDate();
  const monthIndex = (year - today.year) * 12 + (month - today.month);

  return buildCalendarDateInfo(year, month, day, monthIndex);
}
