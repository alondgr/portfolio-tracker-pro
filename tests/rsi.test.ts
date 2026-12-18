import test from 'node:test';
import assert from 'node:assert';
import { calculateRSI, extractValidCloses, getRsiSignal } from '../src/lib/rsi';

test('calculateRSI returns null when fewer than period + 1 closes are provided', () => {
  assert.strictEqual(calculateRSI([100, 101, 102], 14), null);
  assert.strictEqual(calculateRSI([], 14), null);
});

test('calculateRSI returns 100 for monotonically rising closes and 0 for monotonically falling closes', () => {
  const rising = Array.from({ length: 20 }, (_, i) => 100 + i * 2);
  const falling = Array.from({ length: 20 }, (_, i) => 200 - i * 2);
  assert.strictEqual(calculateRSI(rising, 14), 100);
  assert.strictEqual(calculateRSI(falling, 14), 0);
});

test('calculateRSI matches Wilder 14-period reference values', () => {
  // Classic Wilder (1978) / StockCharts reference dataset
  const closes = [
    44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08,
    45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03, 46.41, 46.22, 45.64,
    46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03, 44.18, 44.22, 44.57,
    43.42, 42.66, 43.13,
  ];
  // Expected Wilder RSI on day 15 (index 14) is 70.5 (70.46)
  assert.strictEqual(calculateRSI(closes.slice(0, 15), 14), 70.5);
  // Expected Wilder RSI on final point (index 32) is 37.8 (37.77)
  assert.strictEqual(calculateRSI(closes, 14), 37.8);
});

test('extractValidCloses filters out nulls, NaNs, and non-positive values', () => {
  const quotes = [
    { close: 10 },
    { close: null },
    { close: undefined },
    { close: NaN },
    { close: 0 },
    { close: -5 },
    { close: 12.5 },
  ];
  assert.deepStrictEqual(extractValidCloses(quotes), [10, 12.5]);
});

test('getRsiSignal classifies Oversold, Low, Neutral, Warm, Overbought, and Unknown zones', () => {
  assert.strictEqual(getRsiSignal(25).tone, 'oversold');
  assert.strictEqual(getRsiSignal(30).tone, 'oversold');
  assert.strictEqual(getRsiSignal(35).tone, 'low');
  assert.strictEqual(getRsiSignal(50).tone, 'neutral');
  assert.strictEqual(getRsiSignal(65).tone, 'warm');
  assert.strictEqual(getRsiSignal(70).tone, 'overbought');
  assert.strictEqual(getRsiSignal(82.4).tone, 'overbought');
  assert.strictEqual(getRsiSignal(null).tone, 'unknown');
});
