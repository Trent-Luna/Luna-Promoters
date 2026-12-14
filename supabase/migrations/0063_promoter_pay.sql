-- 0063 — Promoter pay: per-head rates by tier, night milestones, 5% of prepaid
-- booths, a weekly payout run. (NOT APPLIED)
--
-- Trent, 13 Dec 2026: "i want it to have a live dashboard that shows how many
-- people that promoter has had checked in live. I want to incentivize them
-- with $1 per person (or give me your suggestions) and also a 5% commission on
-- pre paid booth bookings", then, on the mock-ups, "perfect go ahead and build
-- it out".
--
-- NOT applied to any database. Applying it is Trent's call. The app is safe
-- either way: until these tables exist, and until `live` is switched on in
-- Admin > Payouts, promoters see the dashboard they have today.
--
-- Additive only and safe to run twice. Nothing existing is altered: no column
-- is added to promoters, guest_registrations or check_ins, and no trigger sits
-- on the door's check-in path. What a promoter earned is worked out on read
-- from the check-ins already recorded (src/lib/pay/logic.ts); these tables
-- hold only the rates, each promoter's weekly cash-or-credit choice, and the
-- weeks an admin has approved.

-- ── Rates and rules: one row ───────────────────────────────────────────────
create table if not exists public.promoter_pay_settings (
  id                   integer primary key default 1 check (id = 1),
  live                 boolean not null default false,
  rate_bronze_cents    integer not null default 100 check (rate_bronze_cents between 0 and 5000),
  rate_silver_cents    integer not null default 150 check (rate_silver_cents between 0 and 5000),
  rate_gold_cents      integer not null default 200 check (rate_gold_cents between 0 and 5000),
  rate_elite_cents     integer not null default 200 check (rate_elite_cents between 0 and 5000),
  -- [{"at": 10, "cents": 1000}, …]: a bonus each time a promoter reaches `at`
  -- guests checked in on one night.
  milestones           jsonb   not null default '[{"at":10,"cents":1000},{"at":25,"cents":3000},{"at":50,"cents":7500}]'::jsonb,
  booth_pct            numeric(5,2) not null default 5 check (booth_pct between 0 and 50),
  credit_bonus_pct     integer not null default 50 check (credit_bonus_pct between 0 and 200),
  min_cash_cents       integer not null default 2000 check (min_cash_cents >= 0),
  signup_gap_minutes   integer not null default 30 check (signup_gap_minutes between 0 and 1440),
  tier_window_days     integer not null default 30 check (tier_window_days between 7 and 90),
  earn_promoters       boolean not null default true,
  earn_djs             boolean not null default true,
  earn_staff           boolean not null default false,
  -- Credit is paid as Luna Points in the Luna VIP app (Trent, 13 Dec 2026:
  -- "if they get credit instead of physical cash, they get points added to
  -- their luna VIP app"). The VIP app redeems 100 points for $1 at the till,
  -- so $1 of credit is 100 points.
  credit_as_vip_points boolean not null default true,
  vip_points_per_dollar integer not null default 100 check (vip_points_per_dollar between 1 and 1000),
  updated_at           timestamptz not null default now(),
  updated_by           uuid null
);
insert into public.promoter_pay_settings (id) values (1) on conflict (id) do nothing;

-- ── One row per week once it has been looked at while live: the rates that
--    week is paid on, so a change to the rates starts the following Monday.
create table if not exists public.promoter_pay_weeks (
  week_start   date primary key,           -- the Monday
  rates        jsonb not null,             -- promoter_pay_settings as it stood
  status       text not null default 'open' check (status in ('open','approved')),
  approved_by  uuid null,
  approved_at  timestamptz null,
  created_at   timestamptz not null default now()
);

-- ── Cash or venue credit, chosen by the promoter each week ────────────────
create table if not exists public.promoter_pay_choices (
  promoter_id  uuid not null references public.promoters(id) on delete cascade,
  week_start   date not null,
  pay_as       text not null check (pay_as in ('cash','credit')),
  chosen_at    timestamptz not null default now(),
  primary key (promoter_id, week_start)
);

-- ── What an approved week came to, frozen at approval ─────────────────────
create table if not exists public.promoter_payouts (
  id                uuid primary key default gen_random_uuid(),
  promoter_id       uuid not null references public.promoters(id) on delete cascade,
  week_start        date not null,
  heads             integer not null default 0,
  heads_cents       integer not null default 0,
  milestones_cents  integer not null default 0,
  booths_cents      integer not null default 0,
  total_cents       integer not null default 0,   -- earned this week
  carried_in_cents  integer not null default 0,   -- rolled over from earlier weeks
  pay_as            text not null check (pay_as in ('cash','credit')),
  pay_cents         integer not null default 0,   -- cash to pay, or the credit's value
  -- approved: to be paid. rolled: under the smallest cash payout, carried to
  -- the next week. carried: a rolled week that a later week has picked up.
  status            text not null check (status in ('approved','rolled','carried','paid')),
  detail            jsonb null,
  -- Credit sent to the Luna VIP app as points: how many, and how it went.
  -- sent: the VIP app has added them. no_member: no Luna VIP account under
  -- the promoter's email. not_verified: the account's email isn't confirmed.
  -- failed: the VIP app could not be reached; try again.
  vip_points        integer null,
  vip_status        text null check (vip_status in ('sent','no_member','not_verified','failed')),
  vip_ref           text null,
  vip_sent_at       timestamptz null,
  approved_by       uuid null,
  approved_at       timestamptz not null default now(),
  paid_at           timestamptz null,
  unique (promoter_id, week_start)
);
create index if not exists promoter_payouts_week_idx on public.promoter_payouts (week_start);

-- ── Row level security ─────────────────────────────────────────────────────
alter table public.promoter_pay_settings enable row level security;
alter table public.promoter_pay_weeks    enable row level security;
alter table public.promoter_pay_choices  enable row level security;
alter table public.promoter_payouts      enable row level security;

drop policy if exists pay_settings_read on public.promoter_pay_settings;
create policy pay_settings_read on public.promoter_pay_settings for select using (auth.uid() is not null);
drop policy if exists pay_settings_admin on public.promoter_pay_settings;
create policy pay_settings_admin on public.promoter_pay_settings for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists pay_weeks_read on public.promoter_pay_weeks;
create policy pay_weeks_read on public.promoter_pay_weeks for select using (auth.uid() is not null);
drop policy if exists pay_weeks_admin on public.promoter_pay_weeks;
create policy pay_weeks_admin on public.promoter_pay_weeks for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists pay_choices_own on public.promoter_pay_choices;
create policy pay_choices_own on public.promoter_pay_choices for all
  using (promoter_id = public.my_promoter_id() or public.is_admin())
  with check (promoter_id = public.my_promoter_id() or public.is_admin());

drop policy if exists payouts_read on public.promoter_payouts;
create policy payouts_read on public.promoter_payouts for select using (promoter_id = public.my_promoter_id() or public.is_admin());
drop policy if exists payouts_admin on public.promoter_payouts;
create policy payouts_admin on public.promoter_payouts for all using (public.is_admin()) with check (public.is_admin());

comment on table public.promoter_pay_settings is 'Promoter pay rates and rules (one row). `live` = promoters see the new app and earn. Admin > Payouts.';
comment on table public.promoter_payouts is 'One row per promoter per approved week: what they earned and how it is paid. Earnings before approval are computed on read from check-ins.';
