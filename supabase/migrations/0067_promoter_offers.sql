-- Offers from Luna: notifications Trent writes and sends to promoters himself
-- (Trent, 15 Dec 2026: "build out push notifications in the Luna promoter app
-- so I can sent them incentives").
--
-- A message does two things. It sits on the Tonight tab of everybody it is
-- addressed to, and it is sent as a notification to the phones of those who
-- have switched "Offers from Luna" on. Apple allows a promotional notification
-- only to somebody who has opted in and can opt out in the app, so the switch
-- starts off: no row, or offers_on = false, means no notification.
--
-- NOT APPLIED BY THE BUILD. Applying it is Trent's call. Until it is, the
-- Notifications page says so and the promoter screens are as they were: every
-- read of these tables treats "table missing" as "nothing" (src/lib/push/offers.ts).
--
-- Tables only. Nothing existing is altered, and no trigger sits on the door.
-- All three are reached only by the server with the service role: row level
-- security is on with no policies, so the browser can read none of them.

-- A promoter's answer to "Offers from Luna". One row once they have answered.
create table if not exists public.promoter_offer_prefs (
  promoter_id  uuid primary key references public.promoters(id) on delete cascade,
  offers_on    boolean not null default false,
  answered_at  timestamptz not null default now()
);

-- One row per message sent. The id is made by the page that sends it, so a
-- double press is the same row twice and goes out once.
create table if not exists public.promoter_messages (
  id              uuid primary key,
  title           text not null check (char_length(title) between 1 and 60),
  body            text not null check (char_length(body) between 1 and 200),
  -- Where pressing the notification lands: only ever one of the promoter tabs.
  url             text not null default '/promoter' check (url like '/promoter%'),
  audience        jsonb not null default '{}'::jsonb,
  audience_label  text not null default '',
  -- A test goes to the sender alone and is left out of the history.
  test            boolean not null default false,
  sent_by         uuid null,
  sent_at         timestamptz not null default now(),
  -- When it comes off the Tonight tab.
  show_until      timestamptz not null,
  promoters       integer not null default 0,
  phones_sent     integer not null default 0,
  phones_failed   integer not null default 0
);

create index if not exists promoter_messages_sent_idx on public.promoter_messages (sent_at desc);

-- Who a message was addressed to, settled when it was sent.
create table if not exists public.promoter_message_recipients (
  message_id   uuid not null references public.promoter_messages(id) on delete cascade,
  promoter_id  uuid not null references public.promoters(id) on delete cascade,
  -- Had Offers from Luna on, so their phones were notified.
  notified     boolean not null default false,
  primary key (message_id, promoter_id)
);

create index if not exists promoter_message_recipients_promoter_idx on public.promoter_message_recipients (promoter_id);

alter table public.promoter_offer_prefs        enable row level security;
alter table public.promoter_messages           enable row level security;
alter table public.promoter_message_recipients enable row level security;

revoke all on public.promoter_offer_prefs        from anon, authenticated;
revoke all on public.promoter_messages           from anon, authenticated;
revoke all on public.promoter_message_recipients from anon, authenticated;

comment on table public.promoter_offer_prefs is
  'A promoter''s answer to Offers from Luna in the Luna Promoters app. offers_on = they opted in to offer notifications. Server only.';
comment on table public.promoter_messages is
  'Messages an admin sent to promoters from Admin > Notifications. Shown on the Tonight tab until show_until. Server only.';
comment on table public.promoter_message_recipients is
  'Who each promoter message was addressed to. notified = they had Offers from Luna on. Server only.';
