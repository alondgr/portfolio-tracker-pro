import test from 'node:test';
import assert from 'node:assert';
import {
  calculateCalendarYearRealizedPL,
  getAvailableRealizedYears,
  HoldingForRealizedPL,
} from '../src/lib/realizedPL';

const SAMPLE_HOLDINGS: HoldingForRealizedPL[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    currency: 'USD',
    transactions: [
      { id: '1', type: 'BUY', date: '2025-03-10', quantity: 10, price: 100 },
      // Partial sell at profit in 2026 (+$250)
      { id: '2', type: 'SELL', date: '2026-04-15', quantity: 5, price: 150 },
      // Prior year sell at profit in 2025 (+$40)
      { id: '3', type: 'SELL', date: '2025-11-20', quantity: 2, price: 120 },
    ],
    dividendHistory: [
      { symbol: 'NVDA', date: '2025-06-15', shares: 10, amountPerShare: 0.1, totalPayout: 1.0, currency: 'USD' },
      { symbol: 'NVDA', date: '2026-06-15', shares: 3, amountPerShare: 0.1, totalPayout: 0.3, currency: 'USD' },
    ],
  },
  {
    symbol: 'MSTY',
    name: 'YieldMax MSTR Option Income',
    currency: 'USD',
    transactions: [
      { id: '4', type: 'BUY', date: '2026-01-10', quantity: 100, price: 25 },
      // Sold full position at a loss in 2026 (-$400)
      { id: '5', type: 'SELL', date: '2026-12-20', quantity: 100, price: 21 },
    ],
    dividendHistory: [
      { symbol: 'MSTY', date: '2026-03-01', shares: 100, amountPerShare: 2.0, totalPayout: 200, currency: 'USD' },
      { symbol: 'MSTY', date: '2026-09-01', shares: 100, amountPerShare: 3.0, totalPayout: 300, currency: 'USD' },
    ],
  },
];

test('getAvailableRealizedYears returns unique years from sells and dividends plus current year descending', () => {
  const years = getAvailableRealizedYears(SAMPLE_HOLDINGS, 2026);
  assert.deepStrictEqual(years, [2026, 2025]);
});

test('calculateCalendarYearRealizedPL separates profits, losses, dividends, and computes exact bottom line', () => {
  const report2026 = calculateCalendarYearRealizedPL(SAMPLE_HOLDINGS, 2026);

  // NVDA: 5 sold at $150 vs $100 avg = +$250 profit
  assert.strictEqual(Number(report2026.soldAtProfitTotal.toFixed(2)), 250);
  assert.strictEqual(report2026.winningSalesCount, 1);

  // MSTY: 100 sold at $21 vs $25 avg = -$400 loss
  assert.strictEqual(Number(report2026.soldAtLossTotal.toFixed(2)), -400);
  assert.strictEqual(report2026.losingSalesCount, 1);

  // Net capital P/L = +250 - 400 = -150
  assert.strictEqual(Number(report2026.netSalesPL.toFixed(2)), -150);

  // Dividends in 2026: NVDA 0.30 + MSTY 200 + 300 = 500.30
  assert.strictEqual(Number(report2026.dividendsTotal.toFixed(2)), 500.3);
  assert.strictEqual(report2026.dividends.length, 3);

  // Bottom line = -150 + 500.30 = +350.30 (MSTY's $500 dividends turned a -$400 capital loss into net profit!)
  assert.strictEqual(Number(report2026.bottomLine.toFixed(2)), 350.3);

  // Verify MSTY symbol summary specifically
  const mstySummary = report2026.bySymbol.find((s) => s.symbol === 'MSTY');
  assert.ok(mstySummary);
  assert.strictEqual(Number(mstySummary.soldLoss.toFixed(2)), -400);
  assert.strictEqual(Number(mstySummary.dividends.toFixed(2)), 500);
  assert.strictEqual(Number(mstySummary.bottomLine.toFixed(2)), 100);
});

test('calculateCalendarYearRealizedPL isolates prior calendar year (2025) and supports ALL years', () => {
  const report2025 = calculateCalendarYearRealizedPL(SAMPLE_HOLDINGS, 2025);
  assert.strictEqual(Number(report2025.soldAtProfitTotal.toFixed(2)), 40);
  assert.strictEqual(report2025.soldAtLossTotal, 0);
  assert.strictEqual(Number(report2025.dividendsTotal.toFixed(2)), 1);
  assert.strictEqual(Number(report2025.bottomLine.toFixed(2)), 41);

  const reportAll = calculateCalendarYearRealizedPL(SAMPLE_HOLDINGS, 'ALL');
  assert.strictEqual(Number(reportAll.soldAtProfitTotal.toFixed(2)), 290);
  assert.strictEqual(Number(reportAll.soldAtLossTotal.toFixed(2)), -400);
  assert.strictEqual(Number(reportAll.dividendsTotal.toFixed(2)), 501.3);
  assert.strictEqual(Number(reportAll.bottomLine.toFixed(2)), 391.3);
});
