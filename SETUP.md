# Setting up payments (Comic Studio Premium)

Comic Studio has a free version and a Premium version for **249 kr per year**.
The code is ready; it only needs a Stripe account and three settings in Vercel.

| | Free | Premium |
|---|---|---|
| Pages per book | 3 | Unlimited |
| PDF and PNG exports | Small "Made with Comic Studio · getcomicstudio.com" line | No watermark |

## How the pieces fit

```
"Upgrade" button ──► /api/checkout ──► Stripe's payment page
                                             │ pays
                                             ▼
app opens with ?session_id=… ──► /api/verify ──► asks Stripe: is the subscription active?
                                             │ yes
                                             ▼
                       signed licence saved in the browser (localStorage)
```

- `api/checkout.js` creates a Stripe Checkout Session for the yearly price.
- `api/verify.js` asks Stripe whether the subscription is active and answers with a
  signed licence. The licence is signed with `LICENSE_SIGNING_SECRET`, so nobody can
  edit it to last longer. It is valid for at most 7 days (or until the paid year ends,
  if sooner); the app renews it quietly about once a day while the subscription is active.
- `api/portal.js` opens Stripe's customer portal, where buyers cancel or change card.
- "Restore purchase" asks for the email the buyer paid with, so Premium works on a new
  phone or browser.

There are no accounts and no database: Stripe is the only record of who has paid.
Because the app always asks Stripe for the current status, renewals, failed payments
and cancellations show up within a week without a webhook. If you later need instant
reactions (emails on failed payments, revoking at once on refund) add a webhook
endpoint for `customer.subscription.*`, `invoice.paid`, `invoice.payment_failed`,
`charge.refunded` and `charge.dispute.created`.

**Known tradeoffs** (fine for a small app, worth knowing):
- The limits are checked in the browser. Someone who edits the page's code can get around them.
- "Restore purchase" trusts the email address. Someone who knows a paying customer's
  email could unlock Premium in their own browser. To close that, send a one-time code
  to the email before unlocking.

## 1. Create the Stripe account

1. Sign up at <https://dashboard.stripe.com/register> (country: Sweden, currency SEK).
2. Stay in a **sandbox / test mode** while trying it out (toggle in the dashboard). Nothing is charged there.

## 2. Create the product and yearly price

1. Dashboard → **Product catalog** → **Add product**.
2. Name: `Comic Studio Premium`. Description: `Unlimited pages and clean exports`.
3. Pricing: **Recurring**, **249.00 SEK**, billing period **Yearly**.
4. Save, then open the price and copy its ID. It starts with `price_`.

## 3. Get the API key

Dashboard → **Developers** → **API keys**. Best practice is a **restricted key** (`rk_test_…`)
with these permissions:

- Checkout Sessions: **Write**
- Customers: **Read**
- Subscriptions: **Read**
- Customer portal: **Write**

A normal secret key (`sk_test_…`) also works. Never put the key in the code or in git.

## 4. Turn on the customer portal

Dashboard → **Settings** → **Billing** → **Customer portal** → **Save** (allow cancelling).
Without this, "Manage or cancel subscription" gives an error.

## 5. Add the settings in Vercel

Make a long random signing secret, for example with `openssl rand -base64 48`, then:

```
vercel env add STRIPE_SECRET_KEY        # rk_test_… (later rk_live_…)
vercel env add STRIPE_PRICE_ID          # price_…
vercel env add LICENSE_SIGNING_SECRET   # the random string, at least 32 characters
```

Add them to **Production** and **Preview** (Project → Settings → Environment Variables
works too), then redeploy. Use test keys on Preview and live keys on Production.

## 6. Test a purchase

Open the preview, tap **Upgrade**, pay with card `4242 4242 4242 4242`, any future date
and any CVC. You come back to the app with Premium switched on. Try **Restore** in another
browser with the same email, and **Manage or cancel** from the ★ Premium button.

## 7. VAT (moms)

Selling to private people means charging VAT in their country (25 % in Sweden). Two options:

- **Stripe Tax.** Register for VAT (and EU OSS for other EU countries), add the
  registrations in Dashboard → **Tax**, set the product's tax code and the price's tax
  behaviour ("inclusive" if 249 kr should include moms), then switch on
  `automatic_tax: { enabled: true }` in `api/checkout.js`. Stripe collects nothing until
  a registration is active.
- **A merchant of record** such as Lemon Squeezy, Paddle or Polar. They sell on your
  behalf and handle VAT everywhere for a higher fee (about 5 %). That would replace the
  Stripe calls in `api/`, but the licence idea stays the same.

## Running the tests

```
npm install
npm test                    # unit tests with a fake Stripe
stripe-mock -http-port 12111 & npm test   # also checks the calls against stripe-mock
```
