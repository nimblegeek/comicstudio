// POST /api/portal { token } -> { url } of Stripe's customer portal, where the buyer
// can cancel, change card or download receipts.
import { stripe, handle, json, readJson, readToken, appOrigin } from './_lib/premium.js';

export const POST = handle(async request => {
  const { token } = await readJson(request);
  const { c: customer } = readToken(token);
  const session = await stripe().billingPortal.sessions.create({ customer, return_url: `${appOrigin(request)}/` });
  return json(200, { url: session.url });
});
