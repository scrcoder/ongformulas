# ONG Formulas

ONG Formulas is a responsive pipeline-calculator website for **ongformulas.com**. It starts in preview mode without credentials: the free calculators, formula explanations, and PDF exports work locally. Supabase enables accounts, and Stripe Checkout enables the paid Pro tools.

## Calculator library

| Access | Calculator | Workbook basis |
| --- | --- | --- |
| Free | Pipeline capacity | `Calculations Cheat sheet 2.xlsx` — “Gallons per Foot”; `Pipeline volumes 3.5 in thru 36 in.xlsx` |
| Free | Hydrostatic pressure | `Calculations Cheat sheet 2.xlsx` — “Pressure to Depth” |
| Free | Concrete volume | `Handy Formulas (5) 1.xlsm` — “Concrete” |
| Pro | Gas velocity | `Handy Formulas (5) 1.xlsm` — “Gas Velocity” |
| Pro | Pig speed & run time | `Handy Formulas (5) 1.xlsm` — “Pig Speed” |
| Pro | Water pig tracker | `Calculations Cheat sheet 2.xlsx` — “Pig Tracking Water” |
| Pro | Pig trap dimensions | `Pig Trap Calculator.xlsm` — “DPL-YYY” |

Each calculator shows its equation, definitions, and the current worked substitution. **Export PDF** downloads a report containing the selected calculator, entered values, equations, worked steps, and results.

The initial product configuration is in `lib/product.ts`: the tools listed above are the free/Pro split and the editable display price is **$19/month**. Stripe uses a recurring Price ID configured in the environment; the configured Stripe Price is authoritative for checkout.

## Local setup

1. Install Node.js 20.9 or later and run `npm install`.
2. Copy `.env.example` to `.env.local` (PowerShell: `Copy-Item .env.example .env.local`).
3. Configure the Supabase, Stripe, and public site URL variables below.
4. Run `npm run dev`, then open `http://localhost:3000`.

The app remains useful if credentials are left blank. In that case, signup, Pro status, and checkout are unavailable; free calculators and PDF export still work.

### Supabase

Create a Supabase project and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Apply [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor. Enable email/password authentication and set the site's allowed redirect URL to `http://localhost:3000/**` for local work and `https://ongformulas.com/**` for production.

`SUPABASE_SERVICE_ROLE_KEY` is only used by the Stripe webhook route. Keep it private; never add a `NEXT_PUBLIC_` prefix.

## iOS and Android app

The Expo app in `mobile/` shares the website's calculation definitions and provides a native calculator experience, Supabase sign-in, Pro access checks, formula breakdowns, and shareable calculation PDFs. Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` with the same project values as the website; only the public anon key belongs in the mobile bundle.

1. Copy `mobile/.env.example` to `mobile/.env` (PowerShell: `Copy-Item mobile\.env.example mobile\.env`).
2. From `mobile/`, run `npm install` and `npm run start`.
3. Use Expo Go for the preview or create native builds for iOS and Android with Expo's build service.

Subscriptions are purchased and managed on the website through Stripe; the mobile app reads the same Supabase subscription status and links to the website for billing. Before App Store or Play Store submission, confirm the applicable storefront payment and external-link requirements for the target countries. Store signing, listing setup, review, and release are not performed by this repository.

### Stripe

Create a recurring subscription Price and set its ID as `STRIPE_PRO_PRICE_ID`. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in the server environment. Register a Stripe webhook for `https://ongformulas.com/api/stripe/webhook` and subscribe to:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

Enable Stripe's customer billing portal so existing Pro subscribers can update their payment method or cancel.

For local webhook testing, use the Stripe CLI to forward events to `http://localhost:3000/api/stripe/webhook`; set the CLI-provided signing secret as `STRIPE_WEBHOOK_SECRET`.

### Environment variables

See `.env.example` for the full list. `NEXT_PUBLIC_SITE_URL` must be the canonical origin used for Checkout return URLs. A Stripe recurring Price ID is required in addition to the secret key.

## Deploying on ongformulas.com

Deploy the Next.js app to a host that supports Next.js route handlers (for example, Vercel), add `ongformulas.com` and `www.ongformulas.com` in that host's domain settings, and configure the host's displayed DNS records with the domain registrar. Set `NEXT_PUBLIC_SITE_URL=https://ongformulas.com` and all server-side secrets in the hosting provider's environment settings, then add the production URL to Supabase's allowed redirect URLs and Stripe's webhook endpoint.

This repository configures the app's canonical URL; it does **not** change registrar DNS or deploy the site. DNS propagation and ownership verification must be completed with the domain registrar and hosting provider.

## Verification

- `npm run lint`
- `npm run typecheck`
- `npm test`
- `npm run build`
