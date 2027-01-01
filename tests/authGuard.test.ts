import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAuthSession, requireAuthenticatedUser } from '../src/lib/authGuard';

test('evaluateAuthSession rejects missing or empty userId with HTTP 401', async () => {
  const missing = evaluateAuthSession({ userId: null });
  assert.equal(missing.authorized, false);
  if (!missing.authorized) {
    assert.equal(missing.response.status, 401);
    const body = await missing.response.json();
    assert.equal(body.error, 'Unauthorized');
  }

  const blank = evaluateAuthSession({ userId: '   ' });
  assert.equal(blank.authorized, false);
});

test('requireAuthenticatedUser returns verified userId directly at the data-access layer', async () => {
  const result = await requireAuthenticatedUser(async () => ({ userId: 'user_abc123' }));
  assert.equal(result.authorized, true);
  if (result.authorized) {
    assert.equal(result.userId, 'user_abc123');
  }

  const unauth = await requireAuthenticatedUser(async () => ({ userId: null }));
  assert.equal(unauth.authorized, false);
  if (!unauth.authorized) {
    assert.equal(unauth.response.status, 401);
  }
});
