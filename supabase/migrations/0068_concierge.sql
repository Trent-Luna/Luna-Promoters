-- 0068 — Luna Concierge: hotel and short-stay concierges sign up, get a code,
-- link and QR, send guests to Luna venues and earn points. (NOT APPLIED)
--
-- Trent, 15 Dec 2026, approved the build after seeing the mock-ups ("keep the
-- lime dashboard"). Spec: program.md section 3 (Luna Concierge build spec).
--
-- NOT applied to any database. Applying it is Trent's call. The app is safe
-- either way: every screen that reads these tables is behind CONCIERGE_ENABLED
-- (off unless set to 'true'), and a missing table reads as "nothing".
--
-- Additive, and safe to run twice. What it touches that already exists:
--   * promoters.category: the check constraint is rebuilt to allow 'concierge'.
--     Built from the categories already in the table, so values added outside
--     the migrations (e.g. 'close_friend') stay allowed.
--   * membership_types.key: the same, to allow 'concierge'. The row goes in
--     hidden (active = false, coming_soon = true) until launch.
-- Nothing else existing is altered: no column on promoters, no trigger on the
-- door's check-in path, submit_promoter_application and atlas_signup_points
-- are left exactly as they are.
--
-- Points: every value and every tier threshold defaults to 0 (Trent has not
-- set any). Points are counts of outcomes times a flat number, never dollars
-- spent, never liquor. Only attended / completed outcomes are credited; that
-- rule lives in src/lib/concierge/points.ts and the ledger is append-only.

-- ── 1. promoters.category and membership_types.key allow 'concierge' ───────
do $$
declare
  c record;
  allowed text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.promoters'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%category%'
  loop
    execute format('alter table public.promoters drop constraint %I', c.conname);
  end loop;
  select string_agg(quote_literal(v), ',' order by v) into allowed from (
    select distinct category as v from public.promoters where category is not null
    union select unnest(array['promoter','dj','staff','close_friend','concierge'])
  ) s;
  execute format('alter table public.promoters add constraint promoters_category_chk check (category in (%s))', allowed);
end $$;

do $$
declare
  c record;
  allowed text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.membership_types'::regclass and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%key%'
  loop
    execute format('alter table public.membership_types drop constraint %I', c.conname);
  end loop;
  select string_agg(quote_literal(v), ',' order by v) into allowed from (
    select distinct key as v from public.membership_types
    union select unnest(array['promoter','university','dj','staff','close_friend','concierge'])
  ) s;
  execute format('alter table public.membership_types add constraint membership_types_key_check check (key in (%s))', allowed);
end $$;

-- Hidden until launch: not active, coming soon.
insert into public.membership_types (key, label, active, coming_soon, sort_order)
values ('concierge', 'Luna Concierge', false, true, 5)
on conflict (key) do nothing;

-- ── 2. concierge_profiles: what a concierge told us at sign-up ─────────────
-- A small table of its own rather than more columns on promoters.
create table if not exists public.concierge_profiles (
  id              uuid primary key default gen_random_uuid(),
  promoter_id     uuid not null unique references public.promoters(id) on delete cascade,
  property_name   text not null check (char_length(property_name) between 1 and 120),
  property_type   text not null check (property_type in ('hotel','serviced_apartments','short_stay','other')),
  position_title  text not null check (char_length(position_title) between 1 and 80),
  suburb          text null check (suburb is null or char_length(suburb) <= 80),
  employer_ok     boolean not null default false,
  terms_accepted  boolean not null default false,
  contact_consent boolean not null default false,
  consented_at    timestamptz null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- ── 3. Points config: one row, every value 0, not live ─────────────────────
create table if not exists public.concierge_points_config (
  id                     integer primary key default 1 check (id = 1),
  live                   boolean not null default false,
  pts_guest_checkin      integer not null default 0 check (pts_guest_checkin between 0 and 100000),
  pts_dining_completed   integer not null default 0 check (pts_dining_completed between 0 and 100000),
  pts_booth_completed    integer not null default 0 check (pts_booth_completed between 0 and 100000),
  pts_ticket_paid        integer not null default 0 check (pts_ticket_paid between 0 and 100000),
  pts_guest_signup       integer not null default 0 check (pts_guest_signup between 0 and 100000),
  -- Points earned in a calendar month (Brisbane) to reach each tier. 0 = not set.
  tier_bronze            integer not null default 0 check (tier_bronze >= 0),
  tier_silver            integer not null default 0 check (tier_silver >= 0),
  tier_gold              integer not null default 0 check (tier_gold >= 0),
  tier_elite             integer not null default 0 check (tier_elite >= 0),
  updated_at             timestamptz not null default now(),
  updated_by             uuid null
);
insert into public.concierge_points_config (id) values (1) on conflict (id) do nothing;

-- ── 4. Points ledger: append-only ──────────────────────────────────────────
create table if not exists public.concierge_points_ledger (
  id           uuid primary key default gen_random_uuid(),
  promoter_id  uuid not null references public.promoters(id) on delete restrict,
  source_type  text not null check (source_type in
                 ('guest_checkin','dining_booking','booth_booking','ticket','guest_signup','adjustment')),
  source_id    text not null check (char_length(source_id) between 1 and 200),
  points       integer not null,
  note         text null,
  occurred_at  timestamptz null,
  created_at   timestamptz not null default now(),
  -- The same outcome is credited once, however many times the sync runs.
  constraint concierge_points_ledger_source_uniq unique (promoter_id, source_type, source_id)
);
create index if not exists concierge_points_ledger_promoter_idx on public.concierge_points_ledger (promoter_id, created_at desc);

create or replace function public.concierge_ledger_append_only()
returns trigger language plpgsql as $$
begin
  raise exception 'concierge_points_ledger is append-only: add an adjustment row instead';
end $$;
drop trigger if exists trg_concierge_ledger_no_update on public.concierge_points_ledger;
create trigger trg_concierge_ledger_no_update before update or delete on public.concierge_points_ledger
  for each row execute function public.concierge_ledger_append_only();

-- ── 5. Rewards catalogue and redemptions ───────────────────────────────────
create table if not exists public.reward_catalogue (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 80),
  description  text null check (description is null or char_length(description) <= 300),
  points_cost  integer not null default 0 check (points_cost >= 0),
  active       boolean not null default false,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.reward_redemptions (
  id           uuid primary key default gen_random_uuid(),
  promoter_id  uuid not null references public.promoters(id) on delete restrict,
  reward_id    uuid not null references public.reward_catalogue(id) on delete restrict,
  -- The cost when requested, so a later price change does not move it.
  points_cost  integer not null check (points_cost >= 0),
  status       text not null default 'requested' check (status in ('requested','approved','issued','rejected')),
  reference    text null check (reference is null or char_length(reference) <= 120),
  approved_by  uuid null references public.users(id),
  requested_at timestamptz not null default now(),
  approved_at  timestamptz null,
  issued_at    timestamptz null,
  rejected_at  timestamptz null,
  updated_at   timestamptz not null default now()
);
create index if not exists reward_redemptions_promoter_idx on public.reward_redemptions (promoter_id, requested_at desc);
create index if not exists reward_redemptions_status_idx on public.reward_redemptions (status);

-- ── 6. Row level security ──────────────────────────────────────────────────
-- A concierge reads only their own profile, ledger and redemptions. The
-- catalogue and the config are readable by any signed-in user. Writes are
-- admin only (or the service role, which bypasses RLS); a concierge's own
-- sign-up and reward request go through the security-definer functions below.
alter table public.concierge_profiles      enable row level security;
alter table public.concierge_points_config enable row level security;
alter table public.concierge_points_ledger enable row level security;
alter table public.reward_catalogue        enable row level security;
alter table public.reward_redemptions      enable row level security;

drop policy if exists concierge_profiles_read on public.concierge_profiles;
create policy concierge_profiles_read on public.concierge_profiles for select
  using (promoter_id = public.my_promoter_id() or public.is_admin());
drop policy if exists concierge_profiles_admin on public.concierge_profiles;
create policy concierge_profiles_admin on public.concierge_profiles for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists concierge_config_read on public.concierge_points_config;
create policy concierge_config_read on public.concierge_points_config for select using (auth.uid() is not null);
drop policy if exists concierge_config_admin on public.concierge_points_config;
create policy concierge_config_admin on public.concierge_points_config for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists concierge_ledger_read on public.concierge_points_ledger;
create policy concierge_ledger_read on public.concierge_points_ledger for select
  using (promoter_id = public.my_promoter_id() or public.is_admin());
drop policy if exists concierge_ledger_admin_insert on public.concierge_points_ledger;
create policy concierge_ledger_admin_insert on public.concierge_points_ledger for insert
  with check (public.is_admin());

drop policy if exists reward_catalogue_read on public.reward_catalogue;
create policy reward_catalogue_read on public.reward_catalogue for select using (auth.uid() is not null);
drop policy if exists reward_catalogue_admin on public.reward_catalogue;
create policy reward_catalogue_admin on public.reward_catalogue for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists reward_redemptions_read on public.reward_redemptions;
create policy reward_redemptions_read on public.reward_redemptions for select
  using (promoter_id = public.my_promoter_id() or public.is_admin());
-- No insert/update/delete policy: requests and status changes go through the
-- functions below, which check who is asking.

-- ── 7. Audit: every points, redemption, catalogue and config change ────────
-- Reuses audit_logs through log_action(), like every other admin action.
create or replace function public.concierge_audit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'concierge_points_ledger' then
    perform public.log_action('concierge_points_credited', auth.uid(), null, null, new.promoter_id, null,
      format('%s %s: %s pts', new.source_type, new.source_id, new.points));
  elsif tg_table_name = 'reward_redemptions' then
    if tg_op = 'INSERT' then
      perform public.log_action('concierge_reward_requested', auth.uid(), null, null, new.promoter_id, null,
        format('redemption %s, reward %s, %s pts', new.id, new.reward_id, new.points_cost));
    elsif new.status is distinct from old.status or new.reference is distinct from old.reference then
      perform public.log_action('concierge_reward_' || new.status, auth.uid(), null, null, new.promoter_id, null,
        format('redemption %s: %s -> %s%s', new.id, old.status, new.status,
               case when new.reference is not null then ', ref ' || new.reference else '' end));
    end if;
  elsif tg_table_name = 'reward_catalogue' then
    perform public.log_action('concierge_catalogue_' || lower(tg_op), auth.uid(), null, null, null, null,
      format('reward %s "%s": %s pts, active %s', new.id, new.title, new.points_cost, new.active));
  elsif tg_table_name = 'concierge_points_config' then
    perform public.log_action('concierge_config_updated', auth.uid(), null, null, null, null,
      format('live %s; checkin %s, dining %s, booth %s, ticket %s, signup %s; tiers %s/%s/%s/%s',
        new.live, new.pts_guest_checkin, new.pts_dining_completed, new.pts_booth_completed,
        new.pts_ticket_paid, new.pts_guest_signup,
        new.tier_bronze, new.tier_silver, new.tier_gold, new.tier_elite));
  end if;
  return new;
end $$;

drop trigger if exists trg_concierge_ledger_audit on public.concierge_points_ledger;
create trigger trg_concierge_ledger_audit after insert on public.concierge_points_ledger
  for each row execute function public.concierge_audit();
drop trigger if exists trg_reward_redemptions_audit on public.reward_redemptions;
create trigger trg_reward_redemptions_audit after insert or update on public.reward_redemptions
  for each row execute function public.concierge_audit();
drop trigger if exists trg_reward_catalogue_audit on public.reward_catalogue;
create trigger trg_reward_catalogue_audit after insert or update on public.reward_catalogue
  for each row execute function public.concierge_audit();
drop trigger if exists trg_concierge_config_audit on public.concierge_points_config;
create trigger trg_concierge_config_audit after update on public.concierge_points_config
  for each row execute function public.concierge_audit();

-- ── 8. Sign-up: a promoters row (category 'concierge', pending) + profile ──
-- The same checks as submit_promoter_application (18+, unique email and
-- mobile, referral code), and never auto-approved: a person at Luna reads
-- every concierge application. Called only by the server route
-- /api/concierge/signup (rate-limited, behind CONCIERGE_ENABLED), so it is
-- granted to the service role alone.
create or replace function public.submit_concierge_application(
  p_full_name text, p_mobile text, p_email text, p_dob date,
  p_property_name text, p_property_type text, p_position_title text, p_suburb text,
  p_employer_ok boolean, p_terms boolean, p_contact boolean,
  p_ip text default null, p_ref_code text default null
) returns json language plpgsql security definer set search_path = public as $$
declare new_id uuid; ref_id uuid;
begin
  if p_dob is null or p_dob > (current_date - interval '18 years') then
    return json_build_object('ok',false,'error','under_18');
  end if;
  if not coalesce(p_employer_ok,false) or not coalesce(p_terms,false) or not coalesce(p_contact,false) then
    return json_build_object('ok',false,'error','agreement_required');
  end if;
  if coalesce(btrim(p_full_name),'') = '' or coalesce(btrim(p_mobile),'') = '' or coalesce(btrim(p_email),'') = ''
     or coalesce(btrim(p_property_name),'') = '' or coalesce(btrim(p_position_title),'') = '' then
    return json_build_object('ok',false,'error','missing_fields');
  end if;
  if p_property_type not in ('hotel','serviced_apartments','short_stay','other') then
    return json_build_object('ok',false,'error','property_type');
  end if;
  if exists(select 1 from public.promoters where email = p_email::citext) then
    return json_build_object('ok',false,'error','email_exists');
  end if;
  if exists(select 1 from public.promoters where mobile = p_mobile) then
    return json_build_object('ok',false,'error','mobile_exists');
  end if;

  if p_ref_code is not null and p_ref_code <> '' then
    select id into ref_id from public.promoters where promoter_code = p_ref_code and status = 'approved';
  end if;

  insert into public.promoters(full_name,email,mobile,date_of_birth,suburb,other_venue_ids,
      agreement_accepted,agreement_accepted_at,signup_ip,marketing_consent,status,referred_by,category)
  values (btrim(p_full_name),p_email::citext,btrim(p_mobile),p_dob,nullif(btrim(p_suburb),''),'{}',
      true, now(), p_ip, coalesce(p_contact,false), 'pending'::promoter_status, ref_id, 'concierge')
  returning id into new_id;

  insert into public.concierge_profiles(promoter_id,property_name,property_type,position_title,suburb,
      employer_ok,terms_accepted,contact_consent,consented_at)
  values (new_id, btrim(p_property_name), p_property_type, btrim(p_position_title), nullif(btrim(p_suburb),''),
      true, true, true, now());

  perform public.log_action('concierge_applied', null, null, null, new_id, null, null);
  return json_build_object('ok',true,'promoter_id',new_id);
end $$;
revoke all on function public.submit_concierge_application(text,text,text,date,text,text,text,text,boolean,boolean,boolean,text,text) from public, anon, authenticated;
grant execute on function public.submit_concierge_application(text,text,text,date,text,text,text,text,boolean,boolean,boolean,text,text) to service_role;

-- ── 9. A concierge asks for a reward ───────────────────────────────────────
-- Their own record only, an active reward only, and only when the points
-- they have (earned, less what is already asked for or given) cover it.
create or replace function public.request_concierge_reward(p_reward uuid)
returns json language plpgsql security definer set search_path = public as $$
declare pid uuid; cost int; earned int; held int; rid uuid;
begin
  pid := public.my_promoter_id();
  if pid is null or not exists (select 1 from public.promoters where id = pid and category = 'concierge' and status = 'approved') then
    return json_build_object('ok',false,'error','not_concierge');
  end if;
  -- One request at a time per concierge, so two taps cannot spend twice.
  perform pg_advisory_xact_lock(hashtext('concierge_reward:' || pid::text));
  select points_cost into cost from public.reward_catalogue where id = p_reward and active;
  -- A reward whose cost is not set yet (0) cannot be asked for.
  if cost is null or cost <= 0 then return json_build_object('ok',false,'error','not_available'); end if;
  select coalesce(sum(points),0) into earned from public.concierge_points_ledger where promoter_id = pid;
  select coalesce(sum(points_cost),0) into held from public.reward_redemptions
    where promoter_id = pid and status in ('requested','approved','issued');
  if earned - held < cost then return json_build_object('ok',false,'error','not_enough_points'); end if;
  insert into public.reward_redemptions(promoter_id, reward_id, points_cost)
    values (pid, p_reward, cost) returning id into rid;
  return json_build_object('ok',true,'redemption_id',rid);
end $$;
revoke all on function public.request_concierge_reward(uuid) from public, anon;
grant execute on function public.request_concierge_reward(uuid) to authenticated;

-- ── 10. An admin moves a redemption on ─────────────────────────────────────
-- requested -> approved -> issued (with a reference), or requested/approved
-- -> rejected. Anything else is refused.
create or replace function public.admin_set_redemption_status(p_id uuid, p_status text, p_reference text default null)
returns json language plpgsql security definer set search_path = public as $$
declare cur text;
begin
  if not public.is_admin() then return json_build_object('ok',false,'error','not_authorised'); end if;
  select status into cur from public.reward_redemptions where id = p_id for update;
  if cur is null then return json_build_object('ok',false,'error','not_found'); end if;
  if not ((cur = 'requested' and p_status in ('approved','rejected'))
       or (cur = 'approved' and p_status in ('issued','rejected'))) then
    return json_build_object('ok',false,'error','bad_transition');
  end if;
  if p_status = 'issued' and coalesce(btrim(p_reference),'') = '' then
    return json_build_object('ok',false,'error','reference_required');
  end if;
  update public.reward_redemptions set
    status = p_status,
    reference = case when p_status = 'issued' then btrim(p_reference) else reference end,
    approved_by = case when p_status = 'approved' then auth.uid() else approved_by end,
    approved_at = case when p_status = 'approved' then now() else approved_at end,
    issued_at = case when p_status = 'issued' then now() else issued_at end,
    rejected_at = case when p_status = 'rejected' then now() else rejected_at end,
    updated_at = now()
  where id = p_id;
  return json_build_object('ok',true);
end $$;
revoke all on function public.admin_set_redemption_status(uuid,text,text) from public, anon;
grant execute on function public.admin_set_redemption_status(uuid,text,text) to authenticated;

-- ── 11. Atlas: concierge sign-ups, the same shape as atlas_signup_points ───
-- A parallel function rather than a change to atlas_signup_points (0059), so
-- nothing that already calls it sees a different answer. Atlas can union the
-- two. Read-only, no personal data, service role only.
create or replace function public.atlas_concierge_signups(p_from timestamptz, p_to timestamptz)
returns table (
  point_key      text,
  kind           text,
  label          text,
  atlas_venue_id uuid,
  venue_name     text,
  public_path    text,
  admin_path     text,
  in_window      bigint,
  total          bigint,
  last_at        timestamptz,
  active         boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select 'signup:concierge', 'concierge_signup', 'Luna Concierge sign-up', null::uuid, null::text,
         '/memberships/concierge', '/admin/concierge',
         count(p.id) filter (where p.created_at >= p_from and p.created_at < p_to),
         count(p.id) filter (where p.status::text = 'approved'),
         max(p.created_at),
         coalesce((select t.active from membership_types t where t.key = 'concierge'), false)
  from promoters p
  where p.category = 'concierge';
$$;
revoke all on function public.atlas_concierge_signups(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.atlas_concierge_signups(timestamptz, timestamptz) to service_role;

comment on table public.concierge_profiles is 'Luna Concierge: property and role for a promoters row with category concierge.';
comment on table public.concierge_points_config is 'Luna Concierge points per outcome and tier thresholds (one row). All 0 until Trent sets them. Admin > Concierge.';
comment on table public.concierge_points_ledger is 'Luna Concierge points, append-only. One row per credited outcome (unique per promoter, source type, source id).';
comment on table public.reward_catalogue is 'Luna Concierge rewards. No cash value.';
comment on table public.reward_redemptions is 'Luna Concierge reward requests: requested -> approved -> issued, or rejected.';
