// POST /api/checkout -> { url } of a Stripe Checkout page for the yearly Premium plan.
import { stripe, handle, json, appOrigin, HttpError } from './_lib/premium.js';

export const POST = handle(async request => {
  const price = process.env.STRIPE_PRICE_ID;
  if (!price) throw new HttpError(503, 'Payments are not set up yet');
  const origin = appOrigin(request);
  const session = await stripe().checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    allow_promotion_codes: true,
    // Stripe fills in {CHECKOUT_SESSION_ID}; the app sends it to /api/verify.
    success_url: `${origin}/?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?upgrade=cancelled`,
    integration_identifier: 'comicstudio_premium_yearly_qhvkzrma',
  });
  return json(200, { url: session.url });
});
