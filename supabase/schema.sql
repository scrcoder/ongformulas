create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null,
  stripe_subscription_id text unique,
  stripe_payment_intent_id text,
  plan_type text not null default 'monthly' check (plan_type in ('monthly', 'lifetime')),
  status text not null,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions
  alter column stripe_subscription_id drop not null,
  alter column current_period_end drop not null;

alter table public.subscriptions
  add column if not exists stripe_payment_intent_id text,
  add column if not exists plan_type text not null default 'monthly' check (plan_type in ('monthly', 'lifetime'));

create unique index if not exists subscriptions_stripe_payment_intent_id_key
  on public.subscriptions (stripe_payment_intent_id)
  where stripe_payment_intent_id is not null;

alter table public.subscriptions enable row level security;

create policy "Users can read their own subscription"
  on public.subscriptions
  for select
  to authenticated
  using (auth.uid() = user_id);

revoke insert, update, delete on public.subscriptions from anon, authenticated;
grant select on public.subscriptions to authenticated;
