-- 0063_guestlist_closed_days.sql
--
-- No guest list on chosen weekdays, per venue, while the venue still trades.
--
-- Trent, 9 Dec 2026: "lets just turn off guest list in general on fridays"
-- (After Dark). After Dark is OPEN on Fridays (trading_days {5,6}); only the
-- guest list is off. trading_days and blackout_dates both say the venue "isn't
-- open", which is the wrong message, so this is a separate, recurring rule:
-- venues.guestlist_closed_days.
--
-- THIS MIGRATION SETS NO VALUES. The column defaults to '{}' (never closed),
-- so applying it changes nothing for any venue. The After Dark switch is
-- supabase/post-merge/guestlist_closed_days_afterdark.sql, run deliberately.
--
-- DAY NUMBERS are Postgres extract(dow): 0 Sun, 1 Mon … 5 Fri, 6 Sat — the
-- same convention as trading_days (0046) and src/lib/trading.ts.
--
-- Enforced in every public sign-up path:
--   register_guest_vd   (promoter links, public guest list, occasion pages, CRM
--                        route; register_guest_party wraps it and inherits it)
--   register_guest      (older event-id path)
--   join_crew           (/c/<code>)
--   add_group_guest     (pass page "Bringing friends?")
-- and in the two staff paths, add_guest_manual_vd and update_guest_registration
-- (moving a guest), where p_override lets staff add anyway — the same rule as
-- a non-trading night — and the audit note says it was overridden.
--
-- register_guest_vd also now honours events.guestlist_open (the "close list"
-- toggle on the Tonight board / Guest lists screen), which only register_guest
-- checked until now. It reads the night first and never creates it to check.
--
-- Function bodies are copied from 0060 (the latest definition of each); the
-- only changes are the new checks, marked "0063".
--
-- Blocked attempts return
--   {ok:false, error:'guestlist_closed', reason:'closed_weekday', message,
--    venue_name, closed_days, suggested}
-- 'guestlist_closed' is the status the forms already handle for cut-offs;
-- `reason` tells them apart. Cut-off returns are unchanged.

-- ── the rule ────────────────────────────────────────────────────────────────

alter table public.venues
  add column if not exists guestlist_closed_days smallint[] not null default '{}';

alter table public.venues drop constraint if exists venues_guestlist_closed_days_valid;
alter table public.venues add constraint venues_guestlist_closed_days_valid check (
  guestlist_closed_days <@ array[0,1,2,3,4,5,6]::smallint[]
);

comment on column public.venues.guestlist_closed_days is
  'Weekdays with no guest list although the venue trades. Postgres extract(dow): 0 Sun, 1 Mon … 5 Fri, 6 Sat (same as trading_days). Empty = guest list runs every trading night.';

-- Is the guest list off on this date for this venue's weekday?
-- p_date is a calendar DATE (the night), so extract(dow) is already the
-- Brisbane weekday. Never derive this from now() or a UTC timestamp.
create or replace function public.guestlist_closed_on(p_venue uuid, p_date date)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((
    select extract(dow from p_date)::smallint = any (v.guestlist_closed_days)
      from public.venues v where v.id = p_venue
  ), false);
$$;

-- "There's no guest list at Eclipse AfterDark on Fridays."
-- Days read Monday-first, as the trading-days label does:
-- "Fridays", "Fridays and Saturdays", "Fridays, Saturdays and Sundays".
create or replace function public.guestlist_closed_message(p_venue uuid, p_date date)
returns text language plpgsql stable security definer set search_path to 'public' as $$
declare v_name text; v_days smallint[]; names text[]; n int;
begin
  select v.name, v.guestlist_closed_days into v_name, v_days from public.venues v where v.id = p_venue;
  if not found then return null; end if;
  select array_agg((array['Sundays','Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays'])[s.d + 1]
                   order by (s.d + 6) % 7)
    into names
    from (select distinct u.d from unnest(v_days) as u(d)) s;
  n := coalesce(array_length(names, 1), 0);
  if n = 0 then
    return 'There''s no guest list at ' || v_name || ' on that night.';
  elsif n = 1 then
    return 'There''s no guest list at ' || v_name || ' on ' || names[1] || '.';
  end if;
  return 'There''s no guest list at ' || v_name || ' on '
    || array_to_string(names[1:n-1], ', ') || ' and ' || names[n] || '.';
end $$;

-- The next night, counting p_from, that the venue trades AND runs a guest list.
-- What a guest is offered instead of a bare "no".
create or replace function public.next_guestlist_night(p_venue uuid, p_from date, p_within int default 21)
returns date language sql stable security definer set search_path to 'public' as $$
  select d::date
    from generate_series(p_from, p_from + least(greatest(p_within,1), 400), interval '1 day') d
   where public.venue_trades(p_venue, d::date)
     and not public.guestlist_closed_on(p_venue, d::date)
   order by d limit 1;
$$;

-- The one refusal every path returns, so the wording lives in one place.
create or replace function public.guestlist_closed_payload(p_venue uuid, p_date date)
returns json language sql stable security definer set search_path to 'public' as $$
  select json_build_object('ok', false, 'error', 'guestlist_closed', 'reason', 'closed_weekday',
    'message', public.guestlist_closed_message(p_venue, p_date),
    'venue_name', v.name,
    'closed_days', v.guestlist_closed_days,
    'suggested', public.next_guestlist_night(p_venue, p_date))
  from public.venues v where v.id = p_venue;
$$;

grant execute on function public.guestlist_closed_on(uuid, date) to anon, authenticated, service_role;
grant execute on function public.guestlist_closed_message(uuid, date) to anon, authenticated, service_role;
grant execute on function public.next_guestlist_night(uuid, date, int) to anon, authenticated, service_role;
grant execute on function public.guestlist_closed_payload(uuid, date) to anon, authenticated, service_role;

-- ── the writers (from 0060) ─────────────────────────────────────────────────

create or replace function public.register_guest_vd(
  p_promoter_code text, p_venue uuid, p_date date, p_first text, p_last text,
  p_mobile text, p_email text, p_dob date, p_instagram text, p_marketing boolean,
  p_occasion text default null, p_source text default null, p_override boolean default false)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare prom record; ven record; eid uuid; g_id uuid; existing uuid; reg record; src text; cut timestamptz;
        v_open boolean;
begin
  select * into prom from public.promoters where promoter_code = p_promoter_code and status = 'approved';
  if prom is null then return json_build_object('ok',false,'error','promoter_not_found'); end if;
  select * into ven from public.venues where id = p_venue and active = true;
  if ven is null then return json_build_object('ok',false,'error','venue_not_found'); end if;
  if p_date is null or p_date < current_date or p_date > (current_date + interval '1 year') then
    return json_build_object('ok',false,'error','bad_date'); end if;
  if p_email is null or btrim(p_email) = '' then
    return json_build_object('ok',false,'error','email_required'); end if;
  if not public.guest_email_ok(p_email) then
    return json_build_object('ok',false,'error','invalid_email'); end if;

  if not coalesce(p_override,false) and not public.venue_trades(p_venue, p_date) then
    return json_build_object('ok',false,'error','not_trading',
      'suggested', public.next_trading_night(p_venue, p_date));
  end if;

  -- 0063: no guest list on this weekday. Not bypassed by p_override: this
  -- function is callable by anon, so the staff override lives in
  -- add_guest_manual_vd / update_guest_registration, which check manages_venue.
  if public.guestlist_closed_on(p_venue, p_date) then
    return public.guestlist_closed_payload(p_venue, p_date);
  end if;

  cut := public.guestlist_cutoff(p_venue, p_date);
  if cut is not null and now() >= cut then
    return json_build_object('ok',false,'error','guestlist_closed','closes_at',cut,
      'suggested', public.next_trading_night(p_venue, p_date + 1));
  end if;

  -- 0063: the night's list closed by staff (events.guestlist_open). Read with
  -- ensure_event's own lookup; the night is not created just to check.
  select e.guestlist_open into v_open from public.events e
    where e.venue_id = p_venue and e.event_date = p_date
    order by e.created_at limit 1;
  if v_open is false then
    return json_build_object('ok',false,'error','guestlist_closed','reason','list_closed',
      'suggested', public.next_guestlist_night(p_venue, p_date + 1));
  end if;

  src := case when p_source ~ '^[a-z0-9][a-z0-9-]{0,39}$' then p_source else null end;
  eid := public.ensure_event(p_venue, p_date);

  select id into g_id from public.guests
    where mobile = p_mobile or (p_email is not null and p_email <> '' and email = p_email::citext) limit 1;
  if g_id is null then
    insert into public.guests(first_name,last_name,mobile,email,date_of_birth,instagram)
      values (p_first,p_last,p_mobile,nullif(p_email,''),p_dob,nullif(p_instagram,''))
      returning id into g_id;
  end if;

  select id into existing from public.guest_registrations where event_id = eid and guest_id = g_id;
  if existing is not null then return json_build_object('ok',false,'error','duplicate'); end if;

  insert into public.guest_registrations(guest_id,promoter_id,event_id,venue_id,marketing_consent,special_occasion,source)
    values (g_id, prom.id, eid, p_venue, coalesce(p_marketing,false), nullif(p_occasion,''), src)
    returning * into reg;
  perform public.log_action('guest_registered', null, p_venue, eid, prom.id, g_id, nullif(p_occasion,''));
  return json_build_object('ok',true,'registration_id',reg.id,'qr_token',reg.qr_token);
end $function$;

create or replace function public.register_guest(
  p_promoter_code text, p_event_id uuid, p_first text, p_last text, p_mobile text,
  p_email text, p_dob date, p_instagram text, p_marketing boolean)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  prom record; ev record; g_id uuid; existing uuid; reg record; cut timestamptz;
begin
  select * into prom from public.promoters where promoter_code = p_promoter_code and status = 'approved';
  if prom is null then return json_build_object('ok',false,'error','promoter_not_found'); end if;

  select * into ev from public.events where id = p_event_id and active = true;
  if ev is null then return json_build_object('ok',false,'error','event_not_found'); end if;
  -- 0063: no guest list on this weekday.
  if public.guestlist_closed_on(ev.venue_id, ev.event_date) then
    return public.guestlist_closed_payload(ev.venue_id, ev.event_date);
  end if;
  cut := public.guestlist_cutoff(ev.venue_id, ev.event_date);
  if not ev.guestlist_open or (cut is not null and now() >= cut) then
    return json_build_object('ok',false,'error','guestlist_closed');
  end if;
  if p_email is not null and btrim(p_email) <> '' and not public.guest_email_ok(p_email) then
    return json_build_object('ok',false,'error','invalid_email');
  end if;

  select id into g_id from public.guests
    where mobile = p_mobile or (p_email is not null and email = p_email::citext) limit 1;
  if g_id is null then
    insert into public.guests(first_name,last_name,mobile,email,date_of_birth,instagram)
      values (p_first,p_last,p_mobile,nullif(p_email,''),p_dob,nullif(p_instagram,''))
      returning id into g_id;
  end if;

  select id into existing from public.guest_registrations where event_id = p_event_id and guest_id = g_id;
  if existing is not null then
    return json_build_object('ok',false,'error','duplicate','registration_id',existing);
  end if;

  insert into public.guest_registrations(guest_id,promoter_id,event_id,venue_id,marketing_consent)
    values (g_id, prom.id, p_event_id, ev.venue_id, coalesce(p_marketing,false))
    returning * into reg;

  perform public.log_action('guest_registered', null, ev.venue_id, p_event_id, prom.id, g_id, null);

  return json_build_object('ok',true,'registration_id',reg.id,'qr_token',reg.qr_token,
    'promoter_name',prom.full_name,'event_name',ev.name);
end $function$;

create or replace function public.add_guest_manual_vd(
  p_venue uuid, p_date date, p_first text, p_last text, p_mobile text, p_email text,
  p_dob date, p_instagram text, p_occasion text default null, p_plus_ones integer default 0,
  p_notes text default null, p_override boolean default false)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare ven record; eid uuid; pid uuid; g_id uuid; existing record; reg record; extras int;
        n_first text; n_last text;
begin
  select * into ven from public.venues where id = p_venue;
  if ven is null then return json_build_object('ok',false,'error','venue_not_found'); end if;
  if not public.manages_venue(p_venue) then return json_build_object('ok',false,'error','not_authorised'); end if;
  if p_date is null or p_date < (current_date - interval '1 day') or p_date > (current_date + interval '1 year') then
    return json_build_object('ok',false,'error','bad_date'); end if;
  if p_email is not null and btrim(p_email) <> '' and not public.guest_email_ok(p_email) then
    return json_build_object('ok',false,'error','invalid_email'); end if;
  if not coalesce(p_override,false) and not public.venue_trades(p_venue, p_date) then
    return json_build_object('ok',false,'error','not_trading',
      'suggested', public.next_trading_night(p_venue, p_date));
  end if;
  -- 0063: no guest list on this weekday, unless staff tick "add anyway".
  if not coalesce(p_override,false) and public.guestlist_closed_on(p_venue, p_date) then
    return public.guestlist_closed_payload(p_venue, p_date);
  end if;

  extras := greatest(0, least(coalesce(p_plus_ones,0), 50));
  eid := public.ensure_event(p_venue, p_date);
  pid := public.ensure_staff_promoter();

  n_first := lower(regexp_replace(coalesce(p_first,''), '\s+', '', 'g'));
  n_last  := lower(regexp_replace(coalesce(p_last,''),  '\s+', '', 'g'));

  select id into g_id from public.guests g
    where (g.mobile = p_mobile or (p_email is not null and p_email <> '' and g.email = p_email::citext))
      and lower(regexp_replace(coalesce(g.first_name,''), '\s+', '', 'g')) = n_first
      and lower(regexp_replace(coalesce(g.last_name,''),  '\s+', '', 'g')) = n_last
    order by g.created_at limit 1;
  if g_id is null then
    insert into public.guests(first_name,last_name,mobile,email,date_of_birth,instagram)
      values (p_first,p_last,p_mobile,nullif(p_email,''),p_dob,nullif(p_instagram,''))
      returning id into g_id;
  end if;

  select r.id, r.created_at, g.first_name, g.last_name, g.mobile, p.full_name as promoter_name
    into existing
  from public.guest_registrations r
  join public.guests g on g.id = r.guest_id
  left join public.promoters p on p.id = r.promoter_id
  where r.event_id = eid and r.guest_id = g_id;
  if existing.id is not null then
    return json_build_object('ok',false,'error','duplicate',
      'existing', json_build_object(
        'registration_id', existing.id,
        'name', trim(coalesce(existing.first_name,'') || ' ' || coalesce(existing.last_name,'')),
        'mobile', existing.mobile,
        'added_at', existing.created_at,
        'promoter', existing.promoter_name,
        'same_mobile', existing.mobile = p_mobile));
  end if;

  insert into public.guest_registrations(guest_id,promoter_id,event_id,venue_id,marketing_consent,special_occasion,plus_ones,notes)
    values (g_id, pid, eid, p_venue, false, nullif(p_occasion,''), extras, nullif(p_notes,'')) returning * into reg;
  perform public.log_action('guest_registered', auth.uid(), p_venue, eid, pid, g_id,
    'manual add' || case when extras > 0 then ' +' || extras else '' end
    || case when coalesce(p_override,false) and not public.venue_trades(p_venue,p_date) then ' (non-trading night, overridden)' else '' end
    || case when coalesce(p_override,false) and public.guestlist_closed_on(p_venue,p_date) then ' (guest list closed weekday, overridden)' else '' end);
  return json_build_object('ok',true,'registration_id',reg.id,'plus_ones',extras);
end $function$;

create or replace function public.update_guest_registration(
  p_registration uuid, p_first text, p_last text, p_mobile text, p_email text,
  p_dob date default null, p_instagram text default null, p_plus_ones integer default 0,
  p_notes text default null, p_occasion text default null,
  p_event_date date default null, p_override boolean default false)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_reg guest_registrations%rowtype; v_extras int; v_was date; v_event uuid; v_moved boolean := false;
begin
  select * into v_reg from guest_registrations where id = p_registration;
  if v_reg.id is null then return json_build_object('ok',false,'error','not_found'); end if;
  if not public.manages_venue(v_reg.venue_id) then return json_build_object('ok',false,'error','not_authorised'); end if;
  if p_first is null or btrim(p_first) = '' then return json_build_object('ok',false,'error','name_required'); end if;
  if p_mobile is null or btrim(p_mobile) = '' then return json_build_object('ok',false,'error','mobile_required'); end if;
  -- Same bad address as the one already stored: leave it, so the rest of the
  -- row can still be saved. Any other bad address is refused.
  if p_email is not null and btrim(p_email) <> '' and not public.guest_email_ok(p_email)
     and not exists (
       select 1 from public.guests g
       where g.id = v_reg.guest_id and g.email = btrim(p_email)::citext
     ) then
    return json_build_object('ok',false,'error','invalid_email');
  end if;

  v_extras := greatest(0, least(coalesce(p_plus_ones,0), 50));
  select event_date into v_was from public.events where id = v_reg.event_id;
  v_event := v_reg.event_id;

  if p_event_date is not null and p_event_date is distinct from v_was then
    if p_event_date < (current_date - interval '1 day') or p_event_date > (current_date + interval '1 year') then
      return json_build_object('ok',false,'error','bad_date');
    end if;
    if not coalesce(p_override,false) and not public.venue_trades(v_reg.venue_id, p_event_date) then
      return json_build_object('ok',false,'error','not_trading',
        'suggested', public.next_trading_night(v_reg.venue_id, p_event_date));
    end if;
    -- 0063: no guest list on that weekday, unless staff tick "add anyway".
    if not coalesce(p_override,false) and public.guestlist_closed_on(v_reg.venue_id, p_event_date) then
      return public.guestlist_closed_payload(v_reg.venue_id, p_event_date);
    end if;
    v_event := public.ensure_event(v_reg.venue_id, p_event_date);
    if exists (select 1 from public.guest_registrations
                where event_id = v_event and guest_id = v_reg.guest_id and id <> p_registration) then
      return json_build_object('ok',false,'error','already_on_that_night');
    end if;
    v_moved := true;
  end if;

  update public.guests set
    first_name = p_first, last_name = p_last, mobile = p_mobile,
    email = nullif(btrim(p_email),'')::citext, date_of_birth = p_dob,
    instagram = nullif(btrim(p_instagram),''), updated_at = now()
    where id = v_reg.guest_id;

  update public.guest_registrations set
    event_id = v_event,
    plus_ones = v_extras, notes = nullif(btrim(p_notes),''),
    special_occasion = nullif(btrim(p_occasion),''), updated_at = now()
    where id = p_registration;

  perform public.log_action('guest_updated', auth.uid(), v_reg.venue_id, v_event,
    v_reg.promoter_id, v_reg.guest_id,
    case when v_moved then 'moved ' || v_was || ' to ' || p_event_date
      || case when coalesce(p_override,false) and public.guestlist_closed_on(v_reg.venue_id, p_event_date)
              then ' (guest list closed weekday, overridden)' else '' end
    else 'edited guest details' end);
  return json_build_object('ok', true, 'moved', v_moved, 'event_date', coalesce(p_event_date, v_was));
end $function$;

create or replace function public.add_group_guest(
  p_token text, p_first text, p_last text, p_mobile text, p_email text default null)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare host record; ev record; g_id uuid; existing uuid; reg record; gid uuid; members int;
begin
  select gr.*, e.event_date, e.guestlist_open into host
    from public.guest_registrations gr join public.events e on e.id = gr.event_id
    where gr.qr_token = p_token;
  if host is null then return json_build_object('ok',false,'error','not_found'); end if;
  if host.event_date < current_date then return json_build_object('ok',false,'error','past_event'); end if;
  if host.status = 'cancelled' then return json_build_object('ok',false,'error','cancelled'); end if;
  -- 0063: no guest list on this weekday (a host registered before the switch
  -- keeps their pass, but cannot add friends to that night).
  if public.guestlist_closed_on(host.venue_id, host.event_date) then
    return public.guestlist_closed_payload(host.venue_id, host.event_date);
  end if;
  if p_first is null or btrim(p_first) = '' or p_mobile is null or length(regexp_replace(p_mobile, '\D', '', 'g')) < 8 then
    return json_build_object('ok',false,'error','bad_input'); end if;
  if p_email is null or btrim(p_email) = '' then
    return json_build_object('ok',false,'error','email_required'); end if;
  if not public.guest_email_ok(p_email) then
    return json_build_object('ok',false,'error','invalid_email'); end if;

  gid := coalesce(host.group_id, host.id);
  if host.group_id is null then
    update public.guest_registrations set group_id = gid where id = host.id;
  end if;
  select count(*) into members from public.guest_registrations where group_id = gid;
  if members >= 10 then return json_build_object('ok',false,'error','group_full'); end if;

  select id into g_id from public.guests
    where mobile = p_mobile or (p_email is not null and p_email <> '' and email = p_email::citext) limit 1;
  if g_id is null then
    insert into public.guests(first_name,last_name,mobile,email)
      values (btrim(p_first), coalesce(btrim(p_last), ''), btrim(p_mobile), nullif(btrim(p_email),''))
      returning id into g_id;
  end if;

  select id into existing from public.guest_registrations where event_id = host.event_id and guest_id = g_id;
  if existing is not null then return json_build_object('ok',false,'error','duplicate'); end if;

  insert into public.guest_registrations(guest_id,promoter_id,event_id,venue_id,marketing_consent,special_occasion,source,group_id,invited_by)
    values (g_id, host.promoter_id, host.event_id, host.venue_id, false, null, host.source, gid, host.id)
    returning * into reg;
  perform public.log_action('guest_registered', null, host.venue_id, host.event_id, host.promoter_id, g_id, 'group invite');
  return json_build_object('ok',true,'registration_id',reg.id,'qr_token',reg.qr_token);
end $$;

create or replace function public.join_crew(
  p_code text, p_first text, p_last text, p_mobile text, p_email text,
  p_dob date default null, p_instagram text default null, p_marketing boolean default false)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare host record; g_id uuid; existing uuid; reg record; members int; v_email text; cut timestamptz;
begin
  select gr.*, e.event_date into host
    from public.guest_registrations gr join public.events e on e.id = gr.event_id
    where gr.crew_code = upper(btrim(p_code));
  if host is null then return json_build_object('ok',false,'error','not_found'); end if;
  if host.status = 'cancelled' then return json_build_object('ok',false,'error','cancelled'); end if;
  if host.event_date < (now() at time zone 'Australia/Brisbane')::date then
    return json_build_object('ok',false,'error','past_event'); end if;
  cut := public.guestlist_cutoff(host.venue_id, host.event_date);
  if cut is not null and now() >= cut then
    return json_build_object('ok',false,'error','guestlist_closed','closes_at',cut); end if;
  -- 0063: no guest list on this weekday.
  if public.guestlist_closed_on(host.venue_id, host.event_date) then
    return public.guestlist_closed_payload(host.venue_id, host.event_date);
  end if;

  if p_first is null or btrim(p_first) = '' or p_mobile is null
     or length(regexp_replace(p_mobile, '\D', '', 'g')) < 8 then
    return json_build_object('ok',false,'error','bad_input'); end if;
  v_email := lower(btrim(coalesce(p_email, '')));
  if v_email = '' then return json_build_object('ok',false,'error','email_required'); end if;
  if not public.guest_email_ok(v_email) then
    return json_build_object('ok',false,'error','invalid_email'); end if;

  select count(*) into members from public.guest_registrations where group_id = host.id;
  if members >= 10 then return json_build_object('ok',false,'error','crew_full'); end if;

  select id into g_id from public.guests
    where mobile = btrim(p_mobile) or email = v_email::citext limit 1;
  if g_id is null then
    insert into public.guests(first_name,last_name,mobile,email,date_of_birth,instagram)
      values (btrim(p_first), coalesce(btrim(p_last), ''), btrim(p_mobile), v_email, p_dob, nullif(btrim(coalesce(p_instagram,'')),''))
      returning id into g_id;
  else
    update public.guests set
        email = case when email is null or email::text = '' then v_email::citext else email end,
        date_of_birth = coalesce(date_of_birth, p_dob),
        instagram = coalesce(nullif(instagram,''), nullif(btrim(coalesce(p_instagram,'')),''))
      where id = g_id;
  end if;

  select id into existing from public.guest_registrations where event_id = host.event_id and guest_id = g_id;
  if existing is not null then return json_build_object('ok',false,'error','duplicate'); end if;

  insert into public.guest_registrations(guest_id,promoter_id,event_id,venue_id,marketing_consent,special_occasion,source,group_id,invited_by)
    values (g_id, host.promoter_id, host.event_id, host.venue_id, coalesce(p_marketing,false), null, host.source, host.id, host.id)
    returning * into reg;
  perform public.log_action('guest_registered', null, host.venue_id, host.event_id, host.promoter_id, g_id, 'crew link');
  return json_build_object('ok',true,'registration_id',reg.id,'qr_token',reg.qr_token);
end $$;

-- ── the readers the forms use (from 0050 / 0054), one key added each ────────

create or replace function public.get_promoter_link(p_code text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare prom record; vens json; blk json;
begin
  select full_name, promoter_code into prom
    from public.promoters where promoter_code = p_code and status = 'approved';
  if prom.promoter_code is null then return null; end if;

  -- trading_days and guestlist_until ride along so the guest form can offer
  -- only nights the list is actually running, without a second round trip.
  -- 0063: guestlist_closed_days too.
  select coalesce(json_agg(to_jsonb(x) order by x.name), '[]'::json) into vens
    from (select id, name, trading_days, guestlist_until, guestlist_closed_days
            from public.venues where active = true order by name) x;

  select coalesce(json_agg(json_build_object('venue_id', venue_id, 'date', blackout_date)), '[]'::json) into blk
    from public.blackout_dates where blackout_date >= current_date;

  return json_build_object('full_name', prom.full_name, 'promoter_code', prom.promoter_code,
    'venues', vens, 'blackouts', blk);
end $function$;

-- get_crew: + guestlist_closed_days, so the friend's page can say so before
-- they type anything. 'state' is unchanged.
create or replace function public.get_crew(p_code text)
returns json language sql stable security definer set search_path to 'public' as $$
  select json_build_object(
    'host_first', g.first_name, 'honoree_name', gr.honoree_name, 'occasion', gr.special_occasion,
    'crew_size', gr.crew_size,
    'venue_id', v.id, 'venue_name', v.name, 'venue_slug', v.slug, 'guestlist_until', v.guestlist_until,
    'guestlist_closed_days', v.guestlist_closed_days,
    'event_date', e.event_date, 'start_time', e.start_time,
    'joined', (select count(*) from public.guest_registrations m
                where m.group_id = gr.id and m.id <> gr.id and m.status <> 'cancelled'),
    'state', case
      when gr.status = 'cancelled' then 'cancelled'
      when e.event_date < (now() at time zone 'Australia/Brisbane')::date then 'past'
      when public.guestlist_cutoff(v.id, e.event_date) is not null
           and now() >= public.guestlist_cutoff(v.id, e.event_date) then 'closed'
      when (select count(*) from public.guest_registrations m where m.group_id = gr.id) >= 10 then 'full'
      else 'open' end
  )
  from public.guest_registrations gr
  join public.guests g on g.id = gr.guest_id
  join public.events e on e.id = gr.event_id
  join public.venues v on v.id = gr.venue_id
  where gr.crew_code = upper(btrim(p_code));
$$;

-- ── verify (read-only; run after applying) ──────────────────────────────────
-- Nothing is closed until the post-merge file runs, so before it:
--   select slug, trading_days, guestlist_closed_days from public.venues order by slug;
--     -- expect '{}' everywhere
-- After supabase/post-merge/guestlist_closed_days_afterdark.sql:
--   select public.guestlist_closed_on(id, date '2026-12-11') as fri_closed,   -- true
--          public.guestlist_closed_on(id, date '2026-12-12') as sat_closed,   -- false
--          public.guestlist_closed_message(id, date '2026-12-11'),           -- There's no guest list at Eclipse AfterDark on Fridays.
--          public.next_guestlist_night(id, date '2026-12-11'),               -- 2026-12-12
--          public.guestlist_closed_payload(id, date '2026-12-11')
--     from public.venues where slug = 'eclipse-afterdark';
--   select slug, public.guestlist_closed_on(id, date '2026-12-11') from public.venues
--    where slug in ('eclipse', 'eclipse-afterdark');                          -- eclipse false, eclipse-afterdark true
--   select (public.get_promoter_link('luna')->'venues');                      -- each venue has guestlist_closed_days
-- Nights whose list staff have closed (register_guest_vd now refuses these):
--   select v.slug, e.event_date from public.events e join public.venues v on v.id = e.venue_id
--    where not e.guestlist_open and e.event_date >= current_date order by 2;
-- Guests already on a closed weekday (they keep their passes; nothing here touches them):
--   select v.slug, e.event_date, count(*) from public.guest_registrations r
--     join public.events e on e.id = r.event_id join public.venues v on v.id = r.venue_id
--    where e.event_date >= current_date and public.guestlist_closed_on(r.venue_id, e.event_date)
--      and r.status <> 'cancelled'
--    group by 1, 2 order by 2;
