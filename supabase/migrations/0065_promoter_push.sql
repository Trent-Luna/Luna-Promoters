-- Somewhere for a promoter's phone to be reachable (the Luna Promoters iPhone
-- app; Trent, 14 Dec 2026: "how do we get the promoter app live in the app
-- store", then "yes" to building it).
--
-- The app registers with Apple and is handed a device token. This is where
-- the token is kept, so that when one of a promoter's guests is scanned in at
-- the door the promoter's phone can be told.
--
-- NOT APPLIED BY THE BUILD. Applying it is Trent's call. Until it is, the app
-- carries on without notifications: every read of these tables is written to
-- treat "table missing" as "no devices" (src/lib/push/send.ts).
--
-- Both tables are reached only by the server with the service role. Row level
-- security is on with no policies, so the browser can read neither: a device
-- token is an address somebody could push to, and stays out of reach.

create table if not exists public.promoter_push_devices (
  id            uuid primary key default gen_random_uuid(),
  promoter_id   uuid not null references public.promoters(id) on delete cascade,
  -- Apple's device token for this phone. Unique, so a phone registering again
  -- updates its row rather than adding a second one and buzzing twice.
  endpoint      text not null unique,
  platform      text not null default 'ios' check (platform in ('ios','android')),
  user_agent    text null,
  last_seen_at  timestamptz null,
  -- Set when Apple says the device is gone. Kept rather than removed, so a
  -- phone that comes back clears it instead of adding a duplicate.
  failed_at     timestamptz null,
  created_at    timestamptz not null default now()
);

create index if not exists promoter_push_devices_live_idx
  on public.promoter_push_devices (promoter_id) where failed_at is null;

-- One row per guest pass a promoter has been told about, so a second scan of
-- the same pass (a group let in in parts, a re-scan) never buzzes twice.
create table if not exists public.promoter_push_sent (
  registration_id uuid primary key references public.guest_registrations(id) on delete cascade,
  promoter_id     uuid not null references public.promoters(id) on delete cascade,
  sent_at         timestamptz not null default now()
);

alter table public.promoter_push_devices enable row level security;
alter table public.promoter_push_sent    enable row level security;

revoke all on public.promoter_push_devices from anon, authenticated;
revoke all on public.promoter_push_sent    from anon, authenticated;

comment on table public.promoter_push_devices is
  'One row per phone a promoter has turned notifications on for in the Luna Promoters app. endpoint = Apple device token. Server only.';
comment on table public.promoter_push_sent is
  'Guest passes a promoter has already been notified about (one notification per pass). Server only.';
