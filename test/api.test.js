// Tests for the paywall functions with a fake Stripe client (no network, no real keys).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.STRIPE_SECRET_KEY = 'sk_test_fake';
process.env.STRIPE_PRICE_ID = 'price_premium_yearly';
process.env.LICENSE_SIGNING_SECRET = 'x'.repeat(40);

const lib = await import('../api/_lib/premium.js');
const { POST: checkout } = await import('../api/checkout.js');
const { POST: verify } = await import('../api/verify.js');
const { POST: portal } = await import('../api/portal.js');

const now = Math.floor(Date.now() / 1000);
const YEAR = 365 * 24 * 3600;
const sub = (o = {}) => ({ id: 'sub_1', status: 'active', customer: 'cus_1',
  items: { data: [{ price: { id: 'price_premium_yearly' }, current_period_end: now + YEAR }] }, ...o });

let calls, db;
function fakeStripe() {
  const log = (name, args) => calls.push([name, ...args]);
  return {
    checkout: { sessions: {
      create: async (...a) => { log('checkout.create', a); return { url: 'https://checkout.stripe.com/c/pay/cs_test_1' }; },
      retrieve: async (...a) => { log('checkout.retrieve', a); const s = db.sessions[a[0]]; if (!s) throw new Error('no such session'); return s; },
    } },
    subscriptions: {
      retrieve: async id => { log('subs.retrieve', [id]); return db.subs[id]; },
      list: async q => { log('subs.list', [q]); return { data: Object.values(db.subs).filter(s => s.customer === q.customer) }; },
    },
    customers: { list: async q => { log('customers.list', [q]); return { data: db.customers.filter(c => c.email === q.email) }; } },
    billingPortal: { sessions: { create: async q => { log('portal.create', [q]); return { url: 'https://billing.stripe.com/p/session/x' }; } } },
  };
}
beforeEach(() => {
  calls = [];
  db = { sessions: {}, subs: { sub_1: sub() }, customers: [{ id: 'cus_1', email: 'jonas@example.com' }] };
  lib.setStripeForTests(fakeStripe());
});

const post = (fn, body, host = 'getcomicstudio.com') => fn(new Request(`https://${host}/api/x`, {
  method: 'POST', headers: { host, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }));

test('checkout creates a yearly subscription session that returns to the app', async () => {
  const res = await post(checkout, {});
  assert.equal(res.status, 200);
  assert.equal((await res.json()).url, 'https://checkout.stripe.com/c/pay/cs_test_1');
  const [, params] = calls[0];
  assert.equal(params.mode, 'subscription');
  assert.deepEqual(params.line_items, [{ price: 'price_premium_yearly', quantity: 1 }]);
  assert.equal(params.allow_promotion_codes, true);
  assert.equal(params.success_url, 'https://getcomicstudio.com/?session_id={CHECKOUT_SESSION_ID}');
  assert.equal(params.payment_method_types, undefined);
});

test('checkout never sends buyers back to a foreign site', async () => {
  await post(checkout, {}, 'evil.example');
  assert.match(calls[0][1].success_url, /^https:\/\/getcomicstudio\.com\//);
  calls = [];
  await post(checkout, {}, 'comicstudio-git-paywall-jasbusinesses.vercel.app');
  assert.match(calls[0][1].success_url, /^https:\/\/comicstudio-git-paywall-jasbusinesses\.vercel\.app\//);
});

test('verify by session_id returns a signed token that expires within a week', async () => {
  db.sessions.cs_test_ok = { mode: 'subscription', status: 'complete', subscription: sub(), customer_details: { email: 'jonas@example.com' } };
  const res = await post(verify, { session_id: 'cs_test_ok' });
  assert.equal(res.status, 200);
  const b = await res.json();
  assert.equal(b.email, 'jonas@example.com');
  assert.equal(b.c, 'cus_1');
  assert.equal(b.pe, now + YEAR);
  assert.ok(b.exp <= now + lib.TOKEN_MAX_AGE + 2 && b.exp > now);
  assert.deepEqual(lib.readToken(b.token).c, 'cus_1');
});

test('verify refuses an unfinished checkout', async () => {
  db.sessions.cs_test_open = { mode: 'subscription', status: 'open', subscription: null };
  assert.equal((await post(verify, { session_id: 'cs_test_open' })).status, 402);
  assert.equal((await post(verify, { session_id: '../../etc' })).status, 400);
});

test('restore by email finds the active subscription', async () => {
  const res = await post(verify, { email: ' Jonas@Example.com ' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).c, 'cus_1');
});

test('restore by email fails for cancelled subscriptions and unknown emails', async () => {
  db.subs.sub_1.status = 'canceled';
  assert.equal((await post(verify, { email: 'jonas@example.com' })).status, 402);
  assert.equal((await post(verify, { email: 'nobody@example.com' })).status, 402);
  assert.equal((await post(verify, { email: 'not-an-email' })).status, 400);
});

test('restore by email ignores subscriptions for other products', async () => {
  db.subs.sub_1.items.data[0].price.id = 'price_something_else';
  assert.equal((await post(verify, { email: 'jonas@example.com' })).status, 402);
});

test('re-verify with a token checks Stripe again', async () => {
  const { token } = lib.makeToken({ customer: 'cus_1', subscription: 'sub_1', periodEnd: now + YEAR });
  assert.equal((await post(verify, { token })).status, 200);
  db.subs.sub_1.status = 'canceled';
  assert.equal((await post(verify, { token })).status, 402);
});

test('an edited token is rejected', async () => {
  const { token } = lib.makeToken({ customer: 'cus_1', subscription: 'sub_1', periodEnd: now + 60 });
  const [body, sig] = token.split('.');
  const p = JSON.parse(Buffer.from(body, 'base64url'));
  p.exp = now + 10 * YEAR;
  const forged = Buffer.from(JSON.stringify(p)).toString('base64url') + '.' + sig;
  assert.equal((await post(verify, { token: forged })).status, 401);
  assert.equal((await post(portal, { token: forged })).status, 401);
});

test('portal opens for the token owner', async () => {
  const { token } = lib.makeToken({ customer: 'cus_1', subscription: 'sub_1', periodEnd: now + YEAR });
  const res = await post(portal, { token });
  assert.equal(res.status, 200);
  assert.equal(calls[0][1].customer, 'cus_1');
  assert.equal(calls[0][1].return_url, 'https://getcomicstudio.com/');
});

test('period end falls back to the old subscription field', () => {
  assert.equal(lib.periodEnd({ current_period_end: 123, items: { data: [] } }), 123);
});

test('bad bodies and missing setup give clear errors', async () => {
  assert.equal((await post(verify, 'not json')).status, 400);
  assert.equal((await post(verify, {})).status, 400);
  const keep = process.env.STRIPE_PRICE_ID;
  delete process.env.STRIPE_PRICE_ID;
  assert.equal((await post(checkout, {})).status, 503);
  process.env.STRIPE_PRICE_ID = keep;
});

test('Stripe errors become a 500 without leaking details', async () => {
  const res = await post(verify, { session_id: 'cs_test_missing' });
  assert.equal(res.status, 500);
  assert.doesNotMatch(JSON.stringify(await res.json()), /no such session/);
});
