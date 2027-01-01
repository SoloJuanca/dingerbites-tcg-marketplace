import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { requireSecret } from '../secrets.js';
import { generateToken, verifyToken } from '../auth.js';
import { isCronRequest } from '../cronAuth.js';
import { signSyncPayload, verifySyncSignature } from '../sync/syncClient.js';

const saved = { ...process.env };
after(() => { process.env = saved; });
const withHeaders = (headers) => ({ headers: new Headers(headers) });

test('a missing or published secret is refused', () => {
  for (const value of ['', '  ', 'your-secret-key', 'replace-with-a-strong-random-secret']) {
    process.env.JWT_SECRET = value;
    assert.throws(() => requireSecret('JWT_SECRET'), /JWT_SECRET/);
    assert.throws(() => generateToken({ id: '1' }));
    assert.throws(() => verifyToken('x'));
  }
});

test('a token signed with the old published key is not accepted', () => {
  process.env.JWT_SECRET = 'a-real-secret';
  assert.equal(verifyToken(jwt.sign({ userId: '1', role: 'superadmin' }, 'your-secret-key')), null);
  assert.equal(verifyToken(generateToken({ id: '1' })).userId, '1');
});

test('cron calls need the exact secret', () => {
  process.env.CRON_SECRET = 'a-real-secret';
  assert.equal(isCronRequest(withHeaders({ authorization: 'Bearer a-real-secret' })), true);
  assert.equal(isCronRequest(withHeaders({ authorization: 'Bearer cron-dev' })), false);
  assert.equal(isCronRequest(withHeaders({})), false);
});

test('stock sync: only a correct signature passes, and a short one does not crash', () => {
  process.env.INTERNAL_SYNC_SECRET = 'a-real-secret';
  const { headers, body } = signSyncPayload({ idempotencyKey: 'k1', body: { action: 'upsert' } });
  assert.equal(verifySyncSignature(withHeaders(headers), body).valid, true);
  assert.equal(verifySyncSignature(withHeaders(headers), `${body} `).valid, false);
  assert.equal(verifySyncSignature(withHeaders({ ...headers, 'x-sync-signature': 'abc' }), body).valid, false);
});
