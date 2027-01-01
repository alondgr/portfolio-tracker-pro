import test from 'node:test';
import assert from 'node:assert';
import {
  normalizeBrokerSymbol,
  parseMexemCsv,
  parseMexemStatementRows,
} from '../src/lib/mexemParser';
import { reconstructPdfRows, redactDiagnosticRow } from '../src/lib/localPdfParser';

test('normalizeBrokerSymbol handles IBKR space-separated share classes', () => {
  assert.strictEqual(normalizeBrokerSymbol('BRK B'), 'BRK-B');
  assert.strictEqual(normalizeBrokerSymbol('  nvda  '), 'NVDA');
  assert.strictEqual(normalizeBrokerSymbol('BF B'), 'BF-B');
});

test('parseMexemStatementRows parses trades, dividends, withholding tax, and open positions chronologically', () => {
  const samplePdfRows: string[][] = [
    ['MEXEM Ltd. / Interactive Brokers Activity Statement'],
    ['January 1, 2026 - December 31, 2026'],
    ['Account Information'],
    ['Account', 'U12345678'],
    ['Base Currency', 'USD'],
    ['Open Positions'],
    ['Stocks'],
    ['USD'],
    ['Symbol', 'Quantity', 'Mult', 'Cost Price', 'Cost Basis', 'Close Price', 'Value', 'Unrealized P/L'],
    ['NVDA', '15', '1', '120.50', '1,807.50', '140.00', '2,100.00', '292.50'],
    ['BRK B', '4', '1', '450.00', '1,800.00', '490.00', '1,960.00', '160.00'],
    ['Total', '', '', '', '3,607.50', '', '4,060.00', '452.50'],
    ['Trades'],
    ['Stocks'],
    ['USD'],
    ['Symbol', 'Date/Time', 'Quantity', 'T. Price', 'C. Price', 'Proceeds', 'Comm/Fee', 'Basis', 'Realized P/L', 'MTM P/L', 'Code'],
    ['MSTY', '2026-12-20,', '15:10:00', '-100', '21.00', '21.10', '2,100.00', '-1.00', '-2,500.00', '-401.00', '-10.00', 'C'],
    ['NVDA', '2026-02-14, 10:30:05', '10', '115.00', '116.00', '-1,150.00', '-1.00', '1,151.00', '0.00', '10.00', 'O'],
    ['NVDA', '2026-06-01, 14:22:10', '-5', '145.00', '144.00', '725.00', '-1.00', '-575.50', '148.50', '5.00', 'C'],
    ['Total', '', '', '', '', '1,675.00', '-3.00', '-1,924.50', '-252.50', '5.00'],
    ['Forex'],
    ['USD.ILS', '2026-01-05, 09:00:00', '5,000', '3.65', '3.66', '-18,250.00', '-2.00', '0', '0', '0', ''],
    ['Dividends'],
    ['USD'],
    ['2026-03-15', 'MSTY(US88636J5275) Cash Dividend USD 2.50 per Share (Ordinary Dividend)', '250.00'],
    ['2026-09-15', 'MSTY(US88636J5275) Cash Dividend USD 3.00 per Share (Ordinary Dividend)', '300.00'],
    ['Total', '', '550.00'],
    ['Withholding Tax'],
    ['USD'],
    ['2026-03-15', 'MSTY(US88636J5275) Cash Dividend USD 2.50 per Share - US Tax', '-62.50'],
    ['2026-09-15', 'MSTY(US88636J5275) Cash Dividend USD 3.00 per Share - US Tax', '-75.00'],
    ['Total', '', '-137.50'],
  ];

  const report = parseMexemStatementRows(samplePdfRows, 'MEXEM_2026.pdf');

  assert.strictEqual(report.reportYear, 2026);
  assert.strictEqual(report.accountMasked, 'U1***678');
  assert.strictEqual(report.trades.length, 3, 'Should parse 3 stock trades and skip Forex + Total rows');
  // Chronological order check
  assert.strictEqual(report.trades[0].date, '2026-02-14');
  assert.strictEqual(report.trades[1].date, '2026-06-01');
  assert.strictEqual(report.trades[2].date, '2026-12-20');

  assert.strictEqual(report.trades[0].type, 'BUY');
  assert.strictEqual(report.trades[1].type, 'SELL');
  assert.strictEqual(report.trades[1].realizedPL, 148.5);
  assert.strictEqual(report.trades[2].realizedPL, -401);

  assert.strictEqual(report.dividends.length, 2);
  assert.strictEqual(report.summary.grossDividendsTotal, 550);
  assert.strictEqual(report.summary.withholdingTaxTotal, -137.5);
  assert.strictEqual(report.summary.netDividendsTotal, 412.5);

  // Net Bottom Line = (148.5 - 401) + 412.5 = 160.0
  assert.strictEqual(Number(report.summary.bottomLineNet.toFixed(2)), 160);

  // Open positions normalized
  assert.strictEqual(report.openPositions.length, 2);
  assert.strictEqual(report.openPositions[1].symbol, 'BRK-B');
  assert.strictEqual(report.openPositions[1].quantity, 4);
});

test('parseMexemCsv parses standard IBKR Activity Statement CSV format', () => {
  const csv = [
    'Statement,Header,Field Name,Field Value',
    'Statement,Data,BrokerName,MEXEM',
    'Statement,Data,Period,"January 1, 2026 - December 31, 2026"',
    'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code',
    'Trades,Data,Order,Stocks,USD,AAPL,"2026-03-10, 11:00:00",5,200.00,201.00,-1000.00,-1.00,1001.00,0.00,5.00,O',
    'Trades,Data,Order,Stocks,USD,AAPL,"2026-08-20, 15:00:00",-5,230.00,229.00,1150.00,-1.00,-1001.00,148.00,-5.00,C',
    'Dividends,Header,Currency,Date,Description,Amount',
    'Dividends,Data,USD,2026-05-15,"AAPL(US0378331005) Cash Dividend USD 0.25 per Share",1.25',
    'Withholding Tax,Header,Currency,Date,Description,Amount',
    'Withholding Tax,Data,USD,2026-05-15,"AAPL(US0378331005) Cash Dividend USD 0.25 per Share - US Tax",-0.31',
  ].join('\n');

  const report = parseMexemCsv(csv, 'MEXEM_2026.csv');
  assert.strictEqual(report.reportYear, 2026);
  assert.strictEqual(report.trades.length, 2);
  assert.strictEqual(report.summary.soldAtProfitTotal, 148);
  assert.strictEqual(report.summary.grossDividendsTotal, 1.25);
  assert.strictEqual(Number(report.summary.netDividendsTotal.toFixed(2)), 0.94);
});

test('reconstructPdfRows groups items by Y coordinate and redactDiagnosticRow strips PII', () => {
  const rows = reconstructPdfRows([
    { str: '120.50', x: 200, y: 500, width: 30 },
    { str: 'NVDA', x: 40, y: 500.5, width: 25 },
    { str: '10', x: 120, y: 500, width: 12 },
    { str: 'AAPL', x: 40, y: 480, width: 25 },
  ]);
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual(rows[0], ['NVDA', '10', '120.50']);
  assert.deepStrictEqual(rows[1], ['AAPL']);

  const redacted = redactDiagnosticRow('Account U12345678 user@example.com TaxID 9876543210 Cash 154.123456789');
  assert.ok(!redacted.includes('U12345678'));
  assert.ok(!redacted.includes('user@example.com'));
  assert.ok(!redacted.includes('9876543210'));
  assert.ok(redacted.includes('154.123456789'), 'Decimal tails should not be falsely redacted');
});
