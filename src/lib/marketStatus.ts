export type MarketStatusPhase =
  | 'OPEN'
  | 'PRE_MARKET'
  | 'AFTER_HOURS'
  | 'OVERNIGHT'
  | 'WEEKEND'
  | 'HOLIDAY'
  | 'EARLY_CLOSE';

export interface UsMarketStatus {
  isOpen: boolean;
  phase: MarketStatusPhase;
  statusLabel: string; // e.g. "Market Open" or "Market Closed"
  reason: string;      // e.g. "Christmas Day (US Market Holiday)" or "Regular trading · closes 4:00 PM ET"
  etTimeLabel: string; // e.g. "1:30 PM ET"
}

interface EtDateParts {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
  dayOfWeek: number; // 0=Sun..6=Sat
  hour: number;  // 0-23
  minute: number; // 0-59
  etTimeLabel: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getEtParts(date: Date): EtDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
  const dayOfWeek = WEEKDAY_MAP[weekdayStr] ?? 1;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value);

  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const etTimeLabel = `${hour12}:${String(minute).padStart(2, '0')} ${ampm} ET`;

  return { year, month, day, dayOfWeek, hour, minute, etTimeLabel };
}

/**
 * Anonymous Gregorian Easter algorithm (returns UTC month 1-12 and day 1-31 for Easter Sunday).
 */
function getEasterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function getGoodFriday(year: number): { month: number; day: number } {
  const easter = getEasterSunday(year);
  const dt = new Date(Date.UTC(year, easter.month - 1, easter.day));
  dt.setUTCDate(dt.getUTCDate() - 2);
  return { month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function getNthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (n - 1) * 7;
}

function getLastWeekdayOfMonth(year: number, month: number, weekday: number): number {
  const lastDay = new Date(Date.UTC(year, month, 0));
  const lastDow = lastDay.getUTCDay();
  const offset = (lastDow - weekday + 7) % 7;
  return lastDay.getUTCDate() - offset;
}

function formatKey(month: number, day: number): string {
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function applyObservedRule(
  year: number,
  month: number,
  day: number,
  allowFridayObserve: boolean = true
): { month: number; day: number; observed: boolean } | null {
  const dt = new Date(Date.UTC(year, month - 1, day));
  const dow = dt.getUTCDay();
  if (dow === 6) {
    if (!allowFridayObserve) return null; // NYSE rule: Saturday New Year's Day is NOT observed on Dec 31
    dt.setUTCDate(dt.getUTCDate() - 1);
    return { month: dt.getUTCMonth() + 1, day: dt.getUTCDate(), observed: true };
  }
  if (dow === 0) {
    dt.setUTCDate(dt.getUTCDate() + 1);
    return { month: dt.getUTCMonth() + 1, day: dt.getUTCDate(), observed: true };
  }
  return { month, day, observed: false };
}

/**
 * Returns the NYSE / NASDAQ holiday name if the given ET date (year, month, day)
 * is a full US stock market holiday, or null otherwise.
 */
export function getUsMarketHolidayName(year: number, month: number, day: number): string | null {
  const key = formatKey(month, day);

  // Fixed-date holidays with NYSE observed rules
  const newYears = applyObservedRule(year, 1, 1, false);
  if (newYears && formatKey(newYears.month, newYears.day) === key) {
    return newYears.observed ? "New Year's Day (Observed)" : "New Year's Day";
  }

  const juneteenth = applyObservedRule(year, 6, 19, true);
  if (juneteenth && formatKey(juneteenth.month, juneteenth.day) === key) {
    return juneteenth.observed ? 'Juneteenth (Observed)' : 'Juneteenth';
  }

  const independence = applyObservedRule(year, 7, 4, true);
  if (independence && formatKey(independence.month, independence.day) === key) {
    return independence.observed ? 'Independence Day (Observed)' : 'Independence Day';
  }

  const christmas = applyObservedRule(year, 12, 25, true);
  if (christmas && formatKey(christmas.month, christmas.day) === key) {
    return christmas.observed ? 'Christmas Day (Observed)' : 'Christmas Day';
  }

  // Floating holidays
  if (month === 1 && day === getNthWeekdayOfMonth(year, 1, 1, 3)) {
    return 'Martin Luther King Jr. Day';
  }
  if (month === 2 && day === getNthWeekdayOfMonth(year, 2, 1, 3)) {
    return "Presidents' Day";
  }
  const goodFriday = getGoodFriday(year);
  if (month === goodFriday.month && day === goodFriday.day) {
    return 'Good Friday';
  }
  if (month === 5 && day === getLastWeekdayOfMonth(year, 5, 1)) {
    return 'Memorial Day';
  }
  if (month === 9 && day === getNthWeekdayOfMonth(year, 9, 1, 1)) {
    return 'Labor Day';
  }
  if (month === 11 && day === getNthWeekdayOfMonth(year, 11, 4, 4)) {
    return 'Thanksgiving Day';
  }

  return null;
}

/**
 * Returns the NYSE / NASDAQ early-close (1:00 PM ET) name if the given ET weekday
 * is a scheduled early close day, or null otherwise.
 */
export function getUsEarlyCloseName(year: number, month: number, day: number, dayOfWeek: number): string | null {
  if (dayOfWeek === 0 || dayOfWeek === 6) return null;
  if (getUsMarketHolidayName(year, month, day)) return null;

  // Day before Independence Day (July 3 on a weekday)
  if (month === 7 && day === 3) {
    return 'Day Before Independence Day';
  }

  // Day after Thanksgiving (Black Friday)
  const thanksgivingDay = getNthWeekdayOfMonth(year, 11, 4, 4);
  if (month === 11 && day === thanksgivingDay + 1) {
    return 'Black Friday';
  }

  // Christmas Eve (Dec 24 on a weekday, when not observed Christmas holiday)
  if (month === 12 && day === 24) {
    return 'Christmas Eve';
  }

  return null;
}

/**
 * Computes live US Stock Market (NYSE / NASDAQ) open/closed status with the exact
 * human-readable reason why it is closed (Holiday, Weekend, Early Close, Pre-Market,
 * After-Hours, or Overnight).
 */
export function getUsMarketStatus(referenceDate: Date = new Date()): UsMarketStatus {
  const { year, month, day, dayOfWeek, hour, minute, etTimeLabel } = getEtParts(referenceDate);
  const minsSinceMidnight = hour * 60 + minute;

  // 1. Check Full US Market Holiday (weekday or observed)
  const holidayName = getUsMarketHolidayName(year, month, day);
  if (holidayName) {
    return {
      isOpen: false,
      phase: 'HOLIDAY',
      statusLabel: 'Market Closed',
      reason: `${holidayName} (US Market Holiday)`,
      etTimeLabel,
    };
  }

  // 2. Check Weekend (Saturday / Sunday in ET)
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    // Check if the upcoming Monday is also a holiday
    const daysUntilMon = dayOfWeek === 6 ? 2 : 1;
    const monday = new Date(Date.UTC(year, month - 1, day + daysUntilMon));
    const monHoliday = getUsMarketHolidayName(
      monday.getUTCFullYear(),
      monday.getUTCMonth() + 1,
      monday.getUTCDate()
    );
    const reopenNote = monHoliday
      ? `Closed Mon for ${monHoliday}`
      : 'Reopens Mon 9:30 AM ET';
    return {
      isOpen: false,
      phase: 'WEEKEND',
      statusLabel: 'Market Closed',
      reason: `Weekend · ${reopenNote}`,
      etTimeLabel,
    };
  }

  // 3. Weekday trading schedule (9:30 AM ET open; 1:00 PM ET early close or 4:00 PM ET regular close)
  const earlyCloseName = getUsEarlyCloseName(year, month, day, dayOfWeek);
  const openMins = 9 * 60 + 30; // 9:30 AM ET
  const closeMins = earlyCloseName ? 13 * 60 : 16 * 60; // 1:00 PM or 4:00 PM ET

  if (minsSinceMidnight >= openMins && minsSinceMidnight < closeMins) {
    return {
      isOpen: true,
      phase: 'OPEN',
      statusLabel: 'Market Open',
      reason: earlyCloseName
        ? `NYSE & NASDAQ · Early close 1:00 PM ET (${earlyCloseName})`
        : 'NYSE & NASDAQ · Closes 4:00 PM ET',
      etTimeLabel,
    };
  }

  if (earlyCloseName && minsSinceMidnight >= closeMins) {
    return {
      isOpen: false,
      phase: 'EARLY_CLOSE',
      statusLabel: 'Market Closed',
      reason: `${earlyCloseName} · Early close at 1:00 PM ET`,
      etTimeLabel,
    };
  }

  // Pre-market window (4:00 AM - 9:30 AM ET)
  if (minsSinceMidnight >= 4 * 60 && minsSinceMidnight < openMins) {
    return {
      isOpen: false,
      phase: 'PRE_MARKET',
      statusLabel: 'Market Closed',
      reason: 'Pre-market hours · Opens 9:30 AM ET',
      etTimeLabel,
    };
  }

  // After-hours window (4:00 PM - 8:00 PM ET)
  if (minsSinceMidnight >= closeMins && minsSinceMidnight < 20 * 60) {
    return {
      isOpen: false,
      phase: 'AFTER_HOURS',
      statusLabel: 'Market Closed',
      reason: 'After-hours · Regular trading closed 4:00 PM ET',
      etTimeLabel,
    };
  }

  // Overnight / outside standard hours (8:00 PM - 4:00 AM ET)
  return {
    isOpen: false,
    phase: 'OVERNIGHT',
    statusLabel: 'Market Closed',
    reason: 'Outside regular hours (9:30 AM–4:00 PM ET)',
    etTimeLabel,
  };
}
