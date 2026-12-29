-- 0070: Luna VIP points for promoters who share an event.
--
-- Trent, 29 Dec 2026: "can we make it 50 points but i dont want it to be
-- approved ... even just the promoters sharing it would be good".
--
-- One row per promoter, club and night: the same event shared again earns
-- nothing more. Points only, never cash, and kept apart from promoter_payouts.
--
-- NOT APPLIED BY THE BUILD. Until it is, the app treats the missing table as
-- "points for sharing are off" and works exactly as it did (src/lib/share/store.ts).
create table if not exists public.promoter_share_points (
  id           uuid primary key default gen_random_uuid(),
  promoter_id  uuid not null references public.promoters(id) on delete cascade,
  -- The club's key in the What's On feed, and its name as it was.
  venue_key    text not null check (char_length(venue_key) between 1 and 80),
  venue_name   text not null check (char_length(venue_name) between 1 and 120),
  night        date not null,
  points       integer not null check (points between 1 and 500),
  -- null = not sent yet. Only 'sent' means the Luna VIP app has added them.
  vip_status   text check (vip_status in ('sent', 'no_member', 'not_verified', 'failed')),
  vip_ref      text,
  vip_sent_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (promoter_id, venue_key, night)
);

create index if not exists promoter_share_points_unsent_idx
  on public.promoter_share_points (promoter_id, created_at) where vip_status is distinct from 'sent';

alter table public.promoter_share_points enable row level security;

revoke all on public.promoter_share_points from anon, authenticated;

comment on table public.promoter_share_points is
  'Luna VIP points earned by a promoter for sharing an event from the app: once per club per night. Server only.';
