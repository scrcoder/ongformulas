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

The initial product configuration is in `lib/product.ts`: the tools listed above are the free/Pro split, with **$15/month** recurring or **$75** one-time for lifetime access. The Stripe Price IDs configured in Supabase are authoritative for checkout.

## Local setup

1. Install Node.js 20.9 or later and run `npm install`.
2. Copy `.env.example` to `.env.local` (PowerShell: `Copy-Item .env.example .env.local`).
3. Configure the Supabase, Stripe, and public site URL variables below.
4. Run `npm run dev`, then open `http://localhost:3000`.

The app remains useful if credentials are left blank. In that case, signup, Pro status, and checkout are unavailable; free calculators and PDF export still work.

### Supabase

Create a Supabase project and set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Apply [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL editor. Enable email/password authentication and set the site's allowed redirect URL to `http://localhost:3000/**` for local work and `https://ongformulas.com/**` for production.

Subscription status is read directly from the user's row under row-level security. Stripe operations run in Supabase Edge Functions; no server routes or private credentials are included in the GitHub Pages site.

## iOS and Android app

The Expo app in `mobile/` shares the website's calculation definitions and provides a native calculator experience, Supabase sign-in, Pro access checks, formula breakdowns, and shareable calculation PDFs. Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` with the same project values as the website; only the public anon key belongs in the mobile bundle.

1. Copy `mobile/.env.example` to `mobile/.env` (PowerShell: `Copy-Item mobile\.env.example mobile\.env`).
2. From `mobile/`, run `npm install` and `npm run start`.
3. Use Expo Go for the preview or create native builds for iOS and Android with Expo's build service.

Subscriptions are purchased and managed on the website through Stripe; the mobile app reads the same Supabase subscription status and links to the website for billing. Before App Store or Play Store submission, confirm the applicable storefront payment and external-link requirements for the target countries. Store signing, listing setup, review, and release are not performed by this repository.

### Stripe

Create a recurring subscription Price for $15/month and a one-time Price for $75 in Stripe. Install and link the Supabase CLI to your project, then deploy the backend functions:

```sh
supabase login
supabase link --project-ref <your-project-ref>
supabase functions deploy create-checkout
supabase functions deploy billing-portal
supabase functions deploy stripe-webhook --no-verify-jwt
supabase secrets set STRIPE_SECRET_KEY=<secret-key> STRIPE_MONTHLY_PRICE_ID=<monthly-price-id> STRIPE_LIFETIME_PRICE_ID=<lifetime-price-id> STRIPE_WEBHOOK_SECRET=<webhook-signing-secret> SITE_URL=https://ongformulas.com
```

Configure the Stripe webhook endpoint as `https://<your-project-ref>.supabase.co/functions/v1/stripe-webhook` and subscribe to:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `charge.refunded`

Enable Stripe's customer billing portal so monthly subscribers can update their payment method or cancel. Lifetime access is recorded after Stripe confirms the one-time payment; refunded lifetime purchases lose access. Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Keep the Stripe secrets in Supabase's function secrets, never in GitHub Pages variables or the browser bundle.

For local function testing, copy `supabase/functions/.env.example` to `supabase/functions/.env` and add test-mode Stripe values. Run `supabase functions serve --env-file supabase/functions/.env --no-verify-jwt`; the checkout and portal functions still verify the caller with Supabase Auth. Forward Stripe CLI events to the local `stripe-webhook` function and use the CLI-provided signing secret.

### Environment variables

See `.env.example` and `mobile/.env.example` for browser-safe settings. The GitHub Actions build reads `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and optional `NEXT_PUBLIC_BASE_PATH` from repository variables. The Supabase function secrets are configured separately as described above.

## Deploying on GitHub Pages

The Next.js app is configured for static export. The workflow at `.github/workflows/deploy-pages.yml` builds the site and publishes `out/` to GitHub Pages when changes are pushed to `main`.

1. In the repository settings, enable **Pages** with **GitHub Actions** as the build and deployment source.
2. Add the repository variables `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Set `NEXT_PUBLIC_BASE_PATH` only if you deploy under a project subpath; leave it blank for the `ongformulas.com` custom domain.
3. Configure `ongformulas.com` in GitHub Pages. The `public/CNAME` file is included in the deployment artifact; add the DNS records GitHub specifies at the domain registrar and wait for verification and TLS provisioning.
4. Add `https://ongformulas.com/**` to Supabase's allowed redirect URLs. Configure the Stripe Edge Function secrets and webhook as described above.

GitHub Pages serves only static files and cannot run Next.js route handlers. This deployment therefore keeps the website static and uses Supabase Edge Functions for authenticated Stripe Checkout, the billing portal, and webhook processing. The GitHub Pages workflow does not deploy Supabase functions or change registrar DNS.

For the default `https://scrcoder.github.io/ongformulas/` project URL, remove `public/CNAME` and set `NEXT_PUBLIC_BASE_PATH=/ongformulas`. The custom domain deployment uses the included CNAME file and an empty base path.

## Verification

- `npm run lint`
- `npm run typecheck`
- `npm test`
- `npm run build`
