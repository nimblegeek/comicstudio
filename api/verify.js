// POST /api/verify with one of:
//   { session_id }  right after paying (Stripe sends the buyer back with it)
//   { email }       "Restore purchase" on a new phone or browser
//   { token }       the app checking in again now and then
// Answers { token, exp, pe, email } when there is an active subscription, otherwise 402.
import { handle, json, readJson, HttpError, licenceFor, subFromSession, subFromEmail, subFromToken } from './_lib/premium.js';

export const POST = handle(async request => {
  const body = await readJson(request);
  const found = body.session_id ? await subFromSession(body.session_id)
    : body.email ? await subFromEmail(body.email)
    : body.token ? await subFromToken(body.token)
    : null;
  if (!found) throw new HttpError(400, 'Nothing to check');
  const licence = licenceFor(found.sub);
  return json(200, { ...licence, email: found.email });
});
