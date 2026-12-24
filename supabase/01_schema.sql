-- =====================================================================
--  Fynero — database setup (ONE file, safe to run more than once)
--  Supabase dashboard → SQL Editor → New query → paste all → Run
--  You should see: "Success. No rows returned"
--
--  Design: everything you see in the app (billed, unbilled, due dates,
--  statements, what people owe you) is CALCULATED from these tables, so
--  there is nothing to keep in sync and nothing that can drift.
-- =====================================================================

-- ---------- profile + settings (one row per user) ----------
create table if not exists public.profiles (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- accounts: credit cards AND savings accounts ----------
-- NOTE: only the LAST 4 digits are stored. Never the full number, never the CVV.
create table if not exists public.accounts (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind            text not null check (kind in ('credit','savings')),
  bank            text not null,
  name            text not null default '',
  last4           text not null default '0000' check (last4 ~ '^[0-9]{4}$'),
  network         text not null default 'visa',
  holder          text not null default '',
  credit_limit    numeric(14,2) not null default 0 check (credit_limit >= 0),
  billing_day     smallint not null default 1  check (billing_day between 1 and 31),  -- statement date
  due_days        smallint not null default 20 check (due_days between 0 and 60),      -- due = statement + N days
  opening_balance numeric(14,2) not null default 0,   -- credit: already owed before tracking | savings: starting balance
  theme           text not null default '#7c5cff',
  pattern         text not null default 'normal',
  helpline        text not null default '',
  archived        boolean not null default false,
  sort_order      int not null default 0,
  created_at      timestamptz not null default now()
);

-- ---------- people you spend for ("tags") ----------
create table if not exists public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null,
  emoji      text not null default '🙂',
  color      text not null default '#ff5c8a',
  phone      text not null default '',
  note       text not null default '',
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- transactions ----------
create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  date        date not null,
  amount      numeric(14,2) not null check (amount > 0),
  type        text not null check (type in ('expense','income','payment','refund')),
  category    text not null default 'General',
  description text not null default '',
  tag_id      uuid references public.tags(id) on delete set null,   -- spent for this person
  tag_amount  numeric(14,2) check (tag_amount is null or tag_amount > 0), -- their part (null = whole amount)
  group_id    uuid,                                                   -- links the two halves of a transfer / bill payment
  note        text not null default '',
  created_at  timestamptz not null default now()
);
-- (added later, safe to re-run) pin a spend to a particular statement, e.g. when the bank posted it late
alter table public.transactions add column if not exists billed_on date;
-- (added later, safe to re-run) more than one person on a spend: [{"tagId": "…", "amount": 400}, …] for the 2nd, 3rd… person
alter table public.transactions add column if not exists tag_extra jsonb;

-- ---------- one-month tweaks to a statement ----------
-- A statement itself is never stored (it is worked out from the card's billing day). A row here only exists when
-- you changed something for ONE month: the bank generated it on another day, printed another due date,
-- or you typed the exact amount from the bank's PDF.
create table if not exists public.statements (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  cycle      date not null,                 -- the normal (billing-day) date of that statement
  stmt_date  date,                          -- real statement date, if different
  due_date   date,                          -- real due date, if different
  billed     numeric(14,2),                 -- amount printed by the bank (null = use the tracked total)
  note       text not null default '',
  created_at timestamptz not null default now(),
  unique (account_id, cycle)
);

-- ---------- money people paid back to you ----------
create table if not exists public.settlements (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  tag_id     uuid not null references public.tags(id) on delete cascade,
  amount     numeric(14,2) not null check (amount > 0),
  date       date not null,
  note       text not null default '',
  created_at timestamptz not null default now()
);

-- ---------- push notification plumbing ----------
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  ua         text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.notification_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  key     text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- v5: a payment from a person can be for one particular card / account ("Mark paid off" on that card)
alter table public.settlements add column if not exists account_id uuid references public.accounts(id) on delete set null;

-- ---------- indexes ----------
create index if not exists tx_user_date_idx on public.transactions (user_id, date desc);
create index if not exists tx_account_idx   on public.transactions (account_id);
create index if not exists tx_tag_idx       on public.transactions (tag_id) where tag_id is not null;
create index if not exists acc_user_idx     on public.accounts (user_id);
create index if not exists set_tag_idx      on public.settlements (tag_id);
create index if not exists stm_account_idx  on public.statements (account_id);

-- ---------- security: every row belongs to exactly one user ----------
alter table public.profiles           enable row level security;
alter table public.accounts           enable row level security;
alter table public.tags               enable row level security;
alter table public.transactions       enable row level security;
alter table public.settlements        enable row level security;
alter table public.statements         enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_log   enable row level security;  -- no policy on purpose: only the server (service role) touches it

do $$
declare t text;
begin
  foreach t in array array['profiles','accounts','tags','transactions','settlements','statements','push_subscriptions']
  loop
    execute format('drop policy if exists "owner full access" on public.%I', t);
    execute format(
      'create policy "owner full access" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t);
  end loop;
end $$;

-- a transaction may only point at accounts / people that belong to the same user
create or replace function public.neocard_check_owner() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if tg_table_name = 'transactions' then
    if not exists (select 1 from public.accounts a where a.id = new.account_id and a.user_id = new.user_id) then
      raise exception 'account does not belong to you';
    end if;
    if new.tag_id is not null and not exists (select 1 from public.tags g where g.id = new.tag_id and g.user_id = new.user_id) then
      raise exception 'person does not belong to you';
    end if;
    if new.tag_extra is not null and jsonb_typeof(new.tag_extra) = 'array' and exists (
      select 1 from jsonb_array_elements(new.tag_extra) e
      where not exists (select 1 from public.tags g where g.id::text = e->>'tagId' and g.user_id = new.user_id)
    ) then
      raise exception 'person does not belong to you';
    end if;
  elsif tg_table_name = 'statements' then
    if not exists (select 1 from public.accounts a where a.id = new.account_id and a.user_id = new.user_id) then
      raise exception 'account does not belong to you';
    end if;
  elsif tg_table_name = 'settlements' then
    if not exists (select 1 from public.tags g where g.id = new.tag_id and g.user_id = new.user_id) then
      raise exception 'person does not belong to you';
    end if;
    if new.account_id is not null and not exists (select 1 from public.accounts a where a.id = new.account_id and a.user_id = new.user_id) then
      raise exception 'account does not belong to you';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tx_owner_check on public.transactions;
create trigger tx_owner_check before insert or update on public.transactions
  for each row execute function public.neocard_check_owner();
drop trigger if exists stm_owner_check on public.statements;
create trigger stm_owner_check before insert or update on public.statements
  for each row execute function public.neocard_check_owner();
drop trigger if exists set_owner_check on public.settlements;
create trigger set_owner_check before insert or update on public.settlements
  for each row execute function public.neocard_check_owner();

-- ---------- grants (explicit, so it also works on projects that no longer auto-grant) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.accounts, public.tags,
      public.transactions, public.settlements, public.statements, public.push_subscriptions to authenticated;
revoke all on public.profiles, public.accounts, public.tags, public.transactions, public.settlements, public.statements,
       public.push_subscriptions, public.notification_log from anon;

-- the server-side notification function (service role) must be able to read your tables.
-- Without this the daily reminders and the "Send a test" button find no devices.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
