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
 * Formats a Date into YYYY-MM-DD in America/New_York time, rolling forward to
 * the next calendar date at 9:00 PM ET (21:00 ET) for 23/5 U.S. equities sessions.
 */
export function computeActiveTradeDateET(
  referenceDate: Date = new Date(),
  isPreHoliday: boolean = false
): string {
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

  const baseUtc = new Date(Date.UTC(year, month - 1, day));

  // Under FINRA 23/5 rules effective Dec 6, 2026:
  // - Regular weekday overnight sessions roll trade_date forward at 9:00 PM ET (21:00)
  // - Pre-holiday TRFs stop at 8:00 PM ET with no overnight session into the holiday
  if (!isPreHoliday && hour >= 21) {
    baseUtc.setUTCDate(baseUtc.getUTCDate() + 1);
  }

  return baseUtc.toISOString().slice(0, 10);
}

/**
 * Resolves a provider's raw market state into the unified 23/5 session status.
 * Respects daily 8:00 PM - 9:00 PM ET maintenance breaks and pre-holiday 8:00 PM ET cutoffs.
 */
export function resolve23HourSessionStatus(
  raw: any,
  referenceDate: Date = new Date()
): MarketSessionStatus {
  const status = String(raw?.market_status ?? raw?.marketState ?? '').toUpperCase();
  const isPreHoliday = Boolean(raw?.is_pre_holiday);
  const activeTradeDate: string =
    typeof raw?.trade_date === 'string' && raw.trade_date.length > 0
      ? raw.trade_date
      : computeActiveTradeDateET(referenceDate, isPreHoliday);

  if (status === 'BREAK_20_21_ET' || status === 'DAILY_BREAK') {
    return { state: 'DAILY_BREAK', activeTradeDate };
  }

  if (isPreHoliday && (status === 'OVERNIGHT' || status === 'LIVE_OVERNIGHT' || status === 'POST')) {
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
 * - Flags the 8:00 PM - 9:00 PM ET daily maintenance break (`BREAK_20_21_ET`)
 */
export function parse23HourEquityTick(raw: any): Normalized23HourTick {
  const sessionStatus = resolve23HourSessionStatus(raw);
  const activeTradeDate = raw?.trade_date ?? sessionStatus.activeTradeDate;

  const price =
    Number(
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
    isDailyMaintenanceBreak: raw?.market_status === 'BREAK_20_21_ET',
    sessionStatus,
  };
}
