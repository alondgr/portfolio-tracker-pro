export interface MarketSessionStatus {
  state: 'LIVE_REGULAR' | 'LIVE_OVERNIGHT' | 'DAILY_BREAK' | 'WEEKEND_HOLIDAY_CLOSED';
  activeTradeDate: string; // YYYY-MM-DD (rolls forward at 9:00 PM ET)
}

export interface Normalized23HourTick {
  ticker: string;
  price: number;
  prevClose: number;
  dailyChange: number;
  dailyChangePct: number;
  tradeDate: string;
  isDailyMaintenanceBreak: boolean;
  sessionStatus: MarketSessionStatus;
}

/**
 * Extracts calendar parts (year, month, day, hour) in America/New_York time.
 */
function getEasternTimeParts(referenceDate: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(referenceDate);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value) % 24;
  return { year, month, day, hour };
}

/**
 * Detects fixed U.S. equity market holiday dates (Christmas Day, New Year's Day,
 * Independence Day) in Eastern Time so holiday-closed sessions never falsely
 * trigger Delayed Quote alerts or expect 23/5 overnight ticks.
 */
export function isUsMarketHolidayET(referenceDate: Date = new Date()): boolean {
  const { month, day } = getEasternTimeParts(referenceDate);
  return (
    (month === 12 && day === 25) ||
    (month === 1 && day === 1) ||
    (month === 7 && day === 4)
  );
}

/**
 * Detects FINRA 23/5 pre-holiday 8:00 PM ET early TRF cutoff windows
 * (e.g. Christmas Eve Dec 24 & New Year's Eve Dec 31 at/after 20:00 ET).
 */
export function isPreHolidayEarlyCutoffET(referenceDate: Date = new Date()): boolean {
  const { month, day, hour } = getEasternTimeParts(referenceDate);
  return ((month === 12 && day === 24) || (month === 12 && day === 31)) && hour >= 20;
}

/**
 * Formats a Date into YYYY-MM-DD in America/New_York time, rolling forward to
 * the next calendar date at 9:00 PM ET (21:00 ET) for 23/5 U.S. equities sessions.
 */
export function computeActiveTradeDateET(
  referenceDate: Date = new Date(),
  isPreHoliday: boolean = false
): string {
  const { year, month, day, hour } = getEasternTimeParts(referenceDate);
  const effectivePreHoliday = isPreHoliday || isPreHolidayEarlyCutoffET(referenceDate);

  const baseUtc = new Date(Date.UTC(year, month - 1, day));

  // Under FINRA 23/5 rules effective Dec 6, 2026:
  // - Regular weekday overnight sessions roll trade_date forward at 9:00 PM ET (21:00)
  // - Pre-holiday TRFs stop at 8:00 PM ET with no overnight session into the holiday
  if (!effectivePreHoliday && hour >= 21) {
    baseUtc.setUTCDate(baseUtc.getUTCDate() + 1);
  }

  return baseUtc.toISOString().slice(0, 10);
}

/**
 * Resolves a provider's raw market state into the unified 23/5 session status.
 * Respects daily 8:00 PM - 9:00 PM ET maintenance breaks, fixed U.S. market holidays,
 * and pre-holiday 8:00 PM ET TRF cutoffs.
 */
export function resolve23HourSessionStatus(
  raw: any,
  referenceDate: Date = new Date()
): MarketSessionStatus {
  const status = String(raw?.market_status ?? raw?.marketState ?? '').toUpperCase();
  const isPreHoliday = Boolean(raw?.is_pre_holiday) || isPreHolidayEarlyCutoffET(referenceDate);
  const activeTradeDate: string =
    typeof raw?.trade_date === 'string' && raw.trade_date.length > 0
      ? raw.trade_date
      : computeActiveTradeDateET(referenceDate, isPreHoliday);

  if (status === 'BREAK_20_21_ET' || status === 'DAILY_BREAK') {
    return { state: 'DAILY_BREAK', activeTradeDate };
  }

  if (
    status === 'CLOSED' ||
    status === 'HOLIDAY' ||
    status === 'MARKET_CLOSED' ||
    (!status && isUsMarketHolidayET(referenceDate))
  ) {
    return { state: 'WEEKEND_HOLIDAY_CLOSED', activeTradeDate };
  }

  if (isPreHoliday && (status === 'OVERNIGHT' || status === 'LIVE_OVERNIGHT' || status === 'POST' || status === 'POSTPOST')) {
    return { state: 'WEEKEND_HOLIDAY_CLOSED', activeTradeDate };
  }

  if (status === 'REGULAR' || status === 'LIVE_REGULAR') {
    return { state: 'LIVE_REGULAR', activeTradeDate };
  }

  if (
    status === 'LIVE_OVERNIGHT' ||
    status === 'OVERNIGHT' ||
    status === 'EXTENDED_OVERNIGHT' ||
    status === 'PRE' ||
    status === 'PREPRE' ||
    status === 'POST' ||
    status === 'POSTPOST'
  ) {
    return { state: 'LIVE_OVERNIGHT', activeTradeDate };
  }

  return { state: 'WEEKEND_HOLIDAY_CLOSED', activeTradeDate };
}

/**
 * Normalizes U.S. equity quote payloads for the Dec 6, 2026 23/5 trading rollout:
 * - Never reads legacy `raw.execution_date` (removed Dec 6, 2026)
 * - Anchors daily P/L strictly to `trade_date` and `previous_close`
 * - Uses extended/overnight price fields when active in `LIVE_OVERNIGHT` sessions
 * - Flags the 8:00 PM - 9:00 PM ET daily maintenance break (`BREAK_20_21_ET` / `DAILY_BREAK`)
 */
export function parse23HourEquityTick(
  raw: any,
  referenceDate: Date = new Date()
): Normalized23HourTick {
  const sessionStatus = resolve23HourSessionStatus(raw, referenceDate);
  const activeTradeDate =
    typeof raw?.trade_date === 'string' && raw.trade_date.length > 0
      ? raw.trade_date
      : sessionStatus.activeTradeDate;

  const rawStatus = String(raw?.market_status ?? raw?.marketState ?? '').toUpperCase();
  const isPreSession = rawStatus === 'PRE' || rawStatus === 'PREPRE';

  const price =
    sessionStatus.state === 'LIVE_OVERNIGHT'
      ? Number(
          raw?.last_price ??
            raw?.price ??
            (isPreSession ? raw?.preMarketPrice : raw?.postMarketPrice) ??
            raw?.postMarketPrice ??
            raw?.preMarketPrice ??
            raw?.regularMarketPrice
        ) || 0
      : Number(
          raw?.last_price ??
            raw?.price ??
            raw?.regularMarketPrice ??
            raw?.postMarketPrice ??
            raw?.preMarketPrice
        ) || 0;

  const prevClose =
    Number(raw?.previous_close ?? raw?.regularMarketPreviousClose) || price;

  const dailyChange = price - prevClose;
  const dailyChangePct = prevClose > 0 ? (dailyChange / prevClose) * 100 : 0;

  return {
    ticker: String(raw?.symbol ?? ''),
    price,
    prevClose,
    dailyChange,
    dailyChangePct,
    tradeDate: activeTradeDate,
    isDailyMaintenanceBreak: sessionStatus.state === 'DAILY_BREAK',
    sessionStatus,
  };
}

/**
 * Selects the most recent tick timestamp ISO string for a raw quote payload,
 * preferring extended-hours timestamps during `LIVE_OVERNIGHT` sessions so valid
 * overnight ticks are not falsely flagged as stale using a 4:00 PM ET regular close time.
 */
export function resolveQuoteTickTimestampIso(
  raw: any,
  sessionStatus: MarketSessionStatus,
  fallbackDate: Date = new Date()
): string {
  const rawStatus = String(raw?.market_status ?? raw?.marketState ?? '').toUpperCase();
  const isPreSession = rawStatus === 'PRE' || rawStatus === 'PREPRE';

  const candidates =
    sessionStatus.state === 'LIVE_OVERNIGHT'
      ? isPreSession
        ? [raw?.last_trade_time, raw?.preMarketTime, raw?.postMarketTime, raw?.regularMarketTime]
        : [raw?.last_trade_time, raw?.postMarketTime, raw?.preMarketTime, raw?.regularMarketTime]
      : [raw?.last_trade_time, raw?.regularMarketTime, raw?.postMarketTime, raw?.preMarketTime];

  for (const candidate of candidates) {
    if (candidate == null) continue;
    const parsed =
      candidate instanceof Date
        ? candidate
        : typeof candidate === 'number'
        ? new Date(candidate < 1e12 ? candidate * 1000 : candidate)
        : new Date(candidate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  return fallbackDate.toISOString();
}
