-- =====================================================================
-- 0062 · Custom-price VIP booth offers (Trent, 3 Dec 2026)
-- ---------------------------------------------------------------------
-- A manager types the booth price on the Guest lists screen and the guest
-- gets a one-off link locked to it, by email and text. The offer itself
-- (amount, token, expiry, used_at, sent_by) lives in the Reservations
-- database (luna-bookings-app1 migration 0138). This app only records what
-- it sent, beside the booth_offer_sent_at stamp that already exists (0042).
--
-- Additive and nullable only. Safe to run twice. The app tolerates these
-- columns not existing yet (it falls back to booth_offer_sent_at, and treats
-- an unreadable opt-out as "do not text").
-- =====================================================================

alter table public.guest_registrations add column if not exists booth_offer_id           uuid;
alter table public.guest_registrations add column if not exists booth_offer_amount_cents integer;
alter table public.guest_registrations add column if not exists booth_offer_booth_id     uuid;
alter table public.guest_registrations add column if not exists booth_offer_channels     text[];
alter table public.guest_registrations add column if not exists booth_offer_expires_at   timestamptz;
alter table public.guest_registrations add column if not exists booth_offer_sent_by      text;

-- Marketing texts are never sent to a guest who has opted out. Nothing set
-- this before; null means "not opted out". Set it to true from a STOP reply
-- (Twilio) or a guest's request.
alter table public.guests add column if not exists marketing_optout boolean;

comment on column public.guest_registrations.booth_offer_id is 'Reservations booth offer id (no token or link is stored here).';
comment on column public.guest_registrations.booth_offer_channels is 'Channels the last booth offer actually reached: email, sms.';
comment on column public.guests.marketing_optout is 'True = never send marketing texts or emails. Null/false = not opted out.';


-- Incoming Twilio STOP replies (src/app/api/webhooks/twilio/sms) set
-- marketing_optout on every guest whose mobile matches the number, whether
-- it was stored as +61…, 04…, or with spaces. Service role only.
create or replace function public.guest_sms_optout(p_mobile text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
  d text := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  local9 text;
begin
  if length(d) < 9 then
    return 0;
  end if;
  local9 := right(d, 9);
  update public.guests
     set marketing_optout = true
   where marketing_optout is distinct from true
     and length(regexp_replace(coalesce(mobile, ''), '[^0-9]', '', 'g')) >= 9
     and right(regexp_replace(coalesce(mobile, ''), '[^0-9]', '', 'g'), 9) = local9;
  get diagnostics n = row_count;
  return n;
end;
$$;

comment on function public.guest_sms_optout(text) is
  'Set marketing_optout on guests whose mobile matches p_mobile (any common AU format). Service role only.';

revoke all on function public.guest_sms_optout(text) from public, anon, authenticated;
grant execute on function public.guest_sms_optout(text) to service_role;
