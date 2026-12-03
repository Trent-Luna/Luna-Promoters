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
