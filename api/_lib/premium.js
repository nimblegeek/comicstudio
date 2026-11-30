// Shared code for the paywall functions in /api.
// Vercel skips files in folders that start with "_", so this is not a URL of its own.
import { createHmac, timingSafeEqual } from 'node:crypto';
import Stripe from 'stripe';

export const STRIPE_API_VERSION = '2026-11-18.endive';
// A token is good for at most this long before the app must ask Stripe again,
// so a cancelled or refunded subscription stops working within a week.
export const TOKEN_MAX_AGE = 7 * 24 * 3600;
const ACTIVE = new Set(['active', 'trialing']);
const ALLOWED_HOSTS = [/^getcomicstudio\.com$/, /^www\.getcomicstudio\.com$/, /^comicstudio[a-z0-9-]*\.vercel\.app$/, /^localhost(:\d+)?$/, /^127\.0\.0\.1(:\d+)?$/];

let client = null;
export function stripe() {
  if (!client) {
    if (!process.env.STRIPE_SECRET_KEY) throw new HttpError(503, 'Payments are not set up yet');
    client = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: STRIPE_API_VERSION });
  }
  return client;
}
export function setStripeForTests(fake) { client = fake; }

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

// Wrap a handler so thrown errors become clean JSON answers.
export const handle = fn => async request => {
  try { return await fn(request); }
  catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: 'Something went wrong talking to the payment service' });
  }
};

export async function readJson(request) {
  try { return await request.json(); } catch { throw new HttpError(400, 'Expected a JSON body'); }
}

// Where Stripe should send the buyer back. Only our own sites are allowed.
export function appOrigin(request) {
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
  if (!ALLOWED_HOSTS.some(re => re.test(host))) return 'https://getcomicstudio.com';
  const local = /^(localhost|127\.0\.0\.1)/.test(host);
  return `${local ? 'http' : 'https'}://${host}`;
}

/* ---------- signed licence token ----------
   The token is "<payload>.<signature>". The payload is plain JSON (base64url) so the
   app can read the expiry; the signature (HMAC-SHA256 with LICENSE_SIGNING_SECRET)
   proves our server made it, so it can't be edited to last longer. */
const b64 = s => Buffer.from(s).toString('base64url');
function secret() {
  const s = process.env.LICENSE_SIGNING_SECRET;
  if (!s || s.length < 32) throw new HttpError(503, 'Payments are not set up yet');
  return s;
}
const sign = body => createHmac('sha256', secret()).update(body).digest('base64url');

export function makeToken({ customer, subscription, periodEnd }, now = Math.floor(Date.now() / 1000)) {
  const payload = { v: 1, c: customer, s: subscription, pe: periodEnd, iat: now, exp: Math.min(periodEnd, now + TOKEN_MAX_AGE) };
  const body = b64(JSON.stringify(payload));
  return { token: `${body}.${sign(body)}`, ...payload };
}

export function readToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) throw new HttpError(400, 'Not a Comic Studio licence');
  const [body, sig] = token.split('.');
  const want = Buffer.from(sign(body)), got = Buffer.from(sig || '');
  if (want.length !== got.length || !timingSafeEqual(want, got)) throw new HttpError(401, 'That licence is not valid');
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); }
  catch { throw new HttpError(400, 'Not a Comic Studio licence'); }
}

/* ---------- reading subscriptions from Stripe ---------- */
// Since API version 2025-03-31 the period end lives on the subscription items.
export function periodEnd(sub) {
  const ends = (sub.items?.data || []).map(i => i.current_period_end).filter(Boolean);
  return ends.length ? Math.min(...ends) : sub.current_period_end;
}
export const isActive = sub => !!sub && ACTIVE.has(sub.status);
const custId = c => (typeof c === 'string' ? c : c?.id);
const subId = s => (typeof s === 'string' ? s : s?.id);

export function licenceFor(sub) {
  if (!isActive(sub)) throw new HttpError(402, 'No active Comic Studio Premium subscription');
  return makeToken({ customer: custId(sub.customer), subscription: sub.id, periodEnd: periodEnd(sub) });
}

export async function subFromSession(sessionId) {
  if (typeof sessionId !== 'string' || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new HttpError(400, 'Unknown checkout');
  const session = await stripe().checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
  if (session.mode !== 'subscription' || session.status !== 'complete' || !session.subscription)
    throw new HttpError(402, 'The payment is not finished yet');
  const sub = typeof session.subscription === 'string'
    ? await stripe().subscriptions.retrieve(session.subscription) : session.subscription;
  return { sub, email: session.customer_details?.email || null };
}

export async function subFromEmail(email) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new HttpError(400, 'Type the email you paid with');
  const customers = await stripe().customers.list({ email: email.trim().toLowerCase(), limit: 10 });
  for (const c of customers.data) {
    const subs = await stripe().subscriptions.list({ customer: c.id, status: 'all', limit: 20 });
    const sub = subs.data.find(s => isActive(s) && priceMatches(s));
    if (sub) return { sub, email: c.email };
  }
  throw new HttpError(402, 'No active Comic Studio Premium subscription for that email');
}

export async function subFromToken(token) {
  const t = readToken(token);
  return { sub: await stripe().subscriptions.retrieve(subId(t.s)), email: null };
}

// Only count subscriptions for our Premium price (the Stripe account may sell other things).
function priceMatches(sub) {
  const want = process.env.STRIPE_PRICE_ID;
  return !want || (sub.items?.data || []).some(i => i.price?.id === want);
}
