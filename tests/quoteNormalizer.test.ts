import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeActiveTradeDateET,
  parse23HourEquityTick,
  resolve23HourSessionStatus,
  resolveQuoteTickTimestampIso,
} from '../src/lib/quoteNormalizer';

test('parse23HourEquityTick anchors strictly to trade_date and previous_close without reading execution_date', () => {
  const tick = parse23HourEquityTick({
    symbol: 'NVDA',
    last_price: 155,
    previous_close: 150,
    trade_date: '2026-12-07',
    market_status: 'LIVE_OVERNIGHT',
  });

  assert.equal(tick.ticker, 'NVDA');
  assert.equal(tick.price, 155);
  assert.equal(tick.prevClose, 150);
  assert.equal(tick.dailyChange, 5);
  assert.ok(Math.abs(tick.dailyChangePct - (5 / 150) * 100) < 1e-9);
  assert.equal(tick.tradeDate, '2026-12-07');
  assert.equal(tick.isDailyMaintenanceBreak, false);
  assert.equal(tick.sessionStatus.state, 'LIVE_OVERNIGHT');
});

test('parse23HourEquityTick detects the 8:00 PM - 9:00 PM ET daily maintenance break', () => {
  const tick = parse23HourEquityTick({
    symbol: 'PLTR',
    price: 72.5,
    previous_close: 70,
    trade_date: '2026-12-07',
    market_status: 'BREAK_20_21_ET',
  });

  assert.equal(tick.isDailyMaintenanceBreak, true);
  assert.equal(tick.sessionStatus.state, 'DAILY_BREAK');
});

test('parse23HourEquityTick supports Yahoo Finance quote objects and falls back prevClose to price when missing', () => {
  const tick = parse23HourEquityTick({
    symbol: 'COIN',
    regularMarketPrice: 310,
    marketState: 'POST',
  });

  assert.equal(tick.ticker, 'COIN');
  assert.equal(tick.price, 310);
  assert.equal(tick.prevClose, 310);
  assert.equal(tick.dailyChange, 0);
  assert.equal(tick.dailyChangePct, 0);
  assert.equal(tick.sessionStatus.state, 'LIVE_OVERNIGHT');
});

test('computeActiveTradeDateET rolls trade date forward at 9:00 PM ET unless pre-holiday', () => {
  // 2026-12-07T02:30:00Z is Sunday Dec 6, 2026 at 9:30 PM EST (UTC-5) -> rolls to 2026-12-07
  const sundayOvernight = new Date('2026-12-07T02:30:00Z');
  assert.equal(computeActiveTradeDateET(sundayOvernight, false), '2026-12-07');

  // Pre-holiday cutoff at 8:00 PM ET does not roll into an overnight session
  assert.equal(computeActiveTradeDateET(sundayOvernight, true), '2026-12-06');

  const preHolidayStatus = resolve23HourSessionStatus(
    { market_status: 'LIVE_OVERNIGHT', is_pre_holiday: true },
    sundayOvernight
  );
  assert.equal(preHolidayStatus.state, 'WEEKEND_HOLIDAY_CLOSED');
});

test('parse23HourEquityTick prefers extended prices during LIVE_OVERNIGHT and detects DAILY_BREAK alias', () => {
  const overnightTick = parse23HourEquityTick({
    symbol: 'NVDA',
    regularMarketPrice: 150,
    postMarketPrice: 154.5,
    regularMarketPreviousClose: 148,
    marketState: 'OVERNIGHT',
  });
  assert.equal(overnightTick.price, 154.5);
  assert.equal(overnightTick.dailyChange, 6.5);
  assert.equal(overnightTick.isDailyMaintenanceBreak, false);

  const breakTick = parse23HourEquityTick({
    symbol: 'PLTR',
    regularMarketPrice: 72,
    marketState: 'DAILY_BREAK',
  });
  assert.equal(breakTick.isDailyMaintenanceBreak, true);
  assert.equal(breakTick.sessionStatus.state, 'DAILY_BREAK');
});

test('resolveQuoteTickTimestampIso prefers postMarketTime over stale regularMarketTime during LIVE_OVERNIGHT', () => {
  const staleRegular = new Date('2026-12-07T21:00:00Z');
  const freshOvernight = new Date('2026-12-08T02:30:00Z');
  const iso = resolveQuoteTickTimestampIso(
    {
      marketState: 'OVERNIGHT',
      regularMarketTime: staleRegular,
      postMarketTime: freshOvernight,
    },
    { state: 'LIVE_OVERNIGHT', activeTradeDate: '2026-12-08' }
  );
  assert.equal(iso, freshOvernight.toISOString());
});
