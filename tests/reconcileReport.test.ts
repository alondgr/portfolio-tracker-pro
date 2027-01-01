import test from 'node:test';
import assert from 'node:assert';
import { parseMexemStatementRows } from '../src/lib/mexemParser';
import { reconcileBrokerReport, ManualHoldingSnapshot } from '../src/lib/reconcileReport';

test('reconcileBrokerReport matches split fills, detects missing trades, price mismatches, and position deltas without mutating manual data', () => {
  const sampleRows: string[][] = [
    ['MEXEM Activity Statement'],
    ['January 1, 2026 - December 31, 2026'],
    ['Open Positions'],
    ['Stocks'],
    ['USD'],
    ['NVDA', '10', '1', '120.00', '1,200.00', '140.00', '1,400.00', '200.00'],
    ['AAPL', '5', '1', '200.00', '1,000.00', '220.00', '1,100.00', '100.00'],
    ['Trades'],
    ['Stocks'],
    ['USD'],
    // Split fill on NVDA same day (4 + 6 = 10 shares @ 120 avg) -> should match single manual BUY of 10 @ 120
    ['NVDA', '2026-03-10, 10:00:01', '4', '120.00', '121.00', '-480.00', '-0.50', '480.50', '0.00', '4.00', 'O'],
    ['NVDA', '2026-03-10, 10:00:02', '6', '120.00', '121.00', '-720.00', '-0.50', '720.50', '0.00', '6.00', 'O'],
    // AAPL buy missing from manual portfolio
    ['AAPL', '2026-05-05, 11:00:00', '5', '200.00', '201.00', '-1,000.00', '-1.00', '1,001.00', '0.00', '5.00', 'O'],
    // MSFT sell with price mismatch (MEXEM 420 vs manual 410)
    ['MSFT', '2026-09-12, 14:00:00', '-2', '420.00', '419.00', '840.00', '-1.00', '-700.00', '139.00', '2.00', 'C'],
    ['Dividends'],
    ['USD'],
    ['2026-06-15', 'NVDA(US67066G1040) Cash Dividend USD 0.10 per Share', '10.00'],
    ['Withholding Tax'],
    ['USD'],
    ['2026-06-15', 'NVDA(US67066G1040) Cash Dividend USD 0.10 per Share - US Tax', '-2.50'],
  ];

  const report = parseMexemStatementRows(sampleRows, 'MEXEM_2026.pdf');

  const manualHoldings: ManualHoldingSnapshot[] = [
    {
      symbol: 'NVDA',
      quantity: 10,
      avgBuyPrice: 120,
      currency: 'USD',
      transactions: [{ id: 'm1', type: 'BUY', date: '2026-03-10', quantity: 10, price: 120 }],
      dividendHistory: [{ symbol: 'NVDA', date: '2026-06-15', shares: 10, amountPerShare: 1.0, totalPayout: 10, currency: 'USD' }],
    },
    {
      symbol: 'MSFT',
      quantity: 0,
      avgBuyPrice: 350,
      currency: 'USD',
      transactions: [
        { id: 'm2', type: 'BUY', date: '2025-01-10', quantity: 2, price: 350 },
        { id: 'm3', type: 'SELL', date: '2026-09-12', quantity: 2, price: 410 }, // $10 price mismatch
      ],
    },
    {
      symbol: 'TSLA',
      quantity: 3,
      avgBuyPrice: 250,
      currency: 'USD',
      transactions: [{ id: 'm4', type: 'BUY', date: '2026-07-01', quantity: 3, price: 250 }], // Extra in manual
    },
  ];

  const snapshotBefore = JSON.stringify(manualHoldings);
  const rec = reconcileBrokerReport(report, manualHoldings);

  // Strict read-only check: manualHoldings was not mutated
  assert.strictEqual(JSON.stringify(manualHoldings), snapshotBefore);

  assert.strictEqual(rec.counts.matchedTrades, 1, 'Split fill NVDA should match single manual NVDA buy');
  assert.strictEqual(rec.counts.missingInManual, 1, 'AAPL buy should be flagged missing in manual');
  assert.strictEqual(rec.counts.extraInManual, 1, 'TSLA manual buy should be flagged extra in manual');
  assert.strictEqual(rec.counts.mismatches, 1, 'MSFT sell should be flagged price mismatch');

  const msftItem = rec.trades.find((t) => t.symbol === 'MSFT');
  assert.strictEqual(msftItem?.status, 'PRICE_MISMATCH');
  assert.strictEqual(msftItem?.priceDelta, 10);

  // Positions: NVDA matched, AAPL missing in manual, TSLA extra in manual
  assert.strictEqual(rec.counts.positionDiscrepancies, 2);
  assert.strictEqual(rec.positions.find((p) => p.symbol === 'NVDA')?.status, 'MATCHED');
  assert.strictEqual(rec.positions.find((p) => p.symbol === 'AAPL')?.status, 'MISSING_IN_MANUAL');
  assert.strictEqual(rec.positions.find((p) => p.symbol === 'TSLA')?.status, 'EXTRA_IN_MANUAL');
});
