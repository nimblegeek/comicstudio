// Runs the real Stripe SDK calls against stripe-mock (https://github.com/stripe/stripe-mock),
// which checks that every parameter we send exists in Stripe's API.
// Start it with `stripe-mock -http-port 12111`; the test skips when it isn't running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';

process.env.STRIPE_SECRET_KEY = 'sk_test_123';
process.env.STRIPE_PRICE_ID = 'price_123';
process.env.LICENSE_SIGNING_SECRET = 'y'.repeat(40);
const lib = await import('../api/_lib/premium.js');
const { POST: checkout } = await import('../api/checkout.js');
const { POST: verify } = await import('../api/verify.js');
const { POST: portal } = await import('../api/portal.js');

const up = await fetch('http://localhost:12111/v1/customers', { headers: { authorization: 'Bearer sk_test_123' } }).then(r => r.ok, () => false);
const post = (fn, body) => fn(new Request('https://getcomicstudio.com/api/x', { method: 'POST', headers: { host: 'getcomicstudio.com' }, body: JSON.stringify(body) }));

test('Stripe accepts the calls we make', { skip: !up && 'stripe-mock is not running' }, async () => {
  lib.setStripeForTests(new Stripe('sk_test_123', { apiVersion: lib.STRIPE_API_VERSION, host: 'localhost', port: 12111, protocol: 'http' }));
  const c = await post(checkout, {});
  assert.equal(c.status, 200, JSON.stringify(await c.clone().json()));
  assert.match((await c.json()).url, /^https:\/\//);
  // stripe-mock returns fixed sample objects, so these reach Stripe and come back with fixture data.
  const e = await post(verify, { email: 'someone@example.com' });
  assert.ok([200, 402].includes(e.status), `email verify gave ${e.status}`);
  const { token } = lib.makeToken({ customer: 'cus_123', subscription: 'sub_123', periodEnd: Math.floor(Date.now() / 1000) + 3600 });
  const p = await post(portal, { token });
  assert.equal(p.status, 200);
  const t = await post(verify, { token });
  assert.ok([200, 402].includes(t.status), `token verify gave ${t.status}`);
});
