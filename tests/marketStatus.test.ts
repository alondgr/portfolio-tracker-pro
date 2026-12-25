import test from 'node:test';
import assert from 'node:assert';
import { getUsMarketStatus, getUsMarketHolidayName } from '../src/lib/marketStatus';

test('getUsMarketStatus detects Christmas Day 2026 as Market Closed with holiday reason', () => {
  // Dec 25, 2026 1:30 PM ET (18:30 UTC)
  const status = getUsMarketStatus(new Date('2026-12-25T18:30:00Z'));
  assert.strictEqual(status.isOpen, false);
  assert.strictEqual(status.phase, 'HOLIDAY');
  assert.strictEqual(status.statusLabel, 'Market Closed');
  assert.ok(status.reason.includes('Christmas Day'));
});

test('getUsMarketStatus detects Christmas Eve 2026 early close after 1:00 PM ET', () => {
  // Dec 24, 2026 2:15 PM ET (19:15 UTC)
  const afterEarlyClose = getUsMarketStatus(new Date('2026-12-24T19:15:00Z'));
  assert.strictEqual(afterEarlyClose.isOpen, false);
  assert.strictEqual(afterEarlyClose.phase, 'EARLY_CLOSE');
  assert.ok(afterEarlyClose.reason.includes('Christmas Eve'));

  // Dec 24, 2026 11:00 AM ET (16:00 UTC) -> still open
  const beforeEarlyClose = getUsMarketStatus(new Date('2026-12-24T16:00:00Z'));
  assert.strictEqual(beforeEarlyClose.isOpen, true);
  assert.ok(beforeEarlyClose.reason.includes('1:00 PM ET'));
});

test('getUsMarketStatus detects regular open, pre-market, after-hours, overnight, and weekend', () => {
  // Regular trading: Mon Dec 21, 2026 10:30 AM ET (15:30 UTC)
  const open = getUsMarketStatus(new Date('2026-12-21T15:30:00Z'));
  assert.strictEqual(open.isOpen, true);
  assert.strictEqual(open.phase, 'OPEN');

  // Pre-market: Mon Dec 21, 2026 8:00 AM ET (13:00 UTC)
  const pre = getUsMarketStatus(new Date('2026-12-21T13:00:00Z'));
  assert.strictEqual(pre.isOpen, false);
  assert.strictEqual(pre.phase, 'PRE_MARKET');
  assert.ok(pre.reason.includes('Pre-market'));

  // After-hours: Mon Dec 21, 2026 5:00 PM ET (22:00 UTC)
  const post = getUsMarketStatus(new Date('2026-12-21T22:00:00Z'));
  assert.strictEqual(post.isOpen, false);
  assert.strictEqual(post.phase, 'AFTER_HOURS');
  assert.ok(post.reason.includes('After-hours'));

  // Overnight: Mon Dec 21, 2026 10:00 PM ET (Dec 22 03:00 UTC)
  const overnight = getUsMarketStatus(new Date('2026-12-22T03:00:00Z'));
  assert.strictEqual(overnight.isOpen, false);
  assert.strictEqual(overnight.phase, 'OVERNIGHT');

  // Weekend: Sat Dec 26, 2026 12:00 PM ET (17:00 UTC)
  const weekend = getUsMarketStatus(new Date('2026-12-26T17:00:00Z'));
  assert.strictEqual(weekend.isOpen, false);
  assert.strictEqual(weekend.phase, 'WEEKEND');
  assert.ok(weekend.reason.includes('Weekend'));
});

test('getUsMarketHolidayName covers major 2026 NYSE holidays including Good Friday and Thanksgiving', () => {
  assert.strictEqual(getUsMarketHolidayName(2026, 1, 1), "New Year's Day");
  assert.strictEqual(getUsMarketHolidayName(2026, 1, 19), 'Martin Luther King Jr. Day');
  assert.strictEqual(getUsMarketHolidayName(2026, 4, 3), 'Good Friday');
  assert.strictEqual(getUsMarketHolidayName(2026, 7, 3), 'Independence Day (Observed)');
  assert.strictEqual(getUsMarketHolidayName(2026, 11, 26), 'Thanksgiving Day');
  assert.strictEqual(getUsMarketHolidayName(2026, 12, 25), 'Christmas Day');
});
