import test from 'node:test';
import assert from 'node:assert';
import { fetchWithUtcAuth, validateUtcTimestampDrift } from '../src/lib/marketFetch';

test('validateUtcTimestampDrift accepts synchronized UTC timestamps within 30s', () => {
  const nowIso = new Date().toISOString();
  const res = validateUtcTimestampDrift(nowIso);
  assert.strictEqual(res.valid, true);
  assert.ok(res.driftMs < 5000);
});

test('validateUtcTimestampDrift rejects timestamps drifting by more than 30s', () => {
  const staleIso = new Date(Date.now() - 45_000).toISOString();
  const res = validateUtcTimestampDrift(staleIso);
  assert.strictEqual(res.valid, false);
  assert.ok(res.driftMs >= 45_000);
});

test('fetchWithUtcAuth sets explicit revalidate window and live-quotes cache tag by default', async () => {
  const originalFetch = globalThis.fetch;
  let capturedInit: any = null;
  globalThis.fetch = (async (_url: any, init?: any) => {
    capturedInit = init;
    return { ok: true, status: 200, statusText: 'OK', json: async () => ({ ok: true }) } as Response;
  }) as typeof fetch;

  try {
    await fetchWithUtcAuth('https://api.marketdata.provider/v1/quotes?symbols=NVDA');
    assert.deepStrictEqual(capturedInit.next, { revalidate: 60, tags: ['live-quotes'] });
    assert.ok(capturedInit.headers['X-Request-Timestamp']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
