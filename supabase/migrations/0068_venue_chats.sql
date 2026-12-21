-- Venue chats: one chat per venue in the Luna Promoters app, for promoters and
-- the Luna team (Trent, 21 Dec 2026: "Let's do a chat for every venue". It
-- replaces the promoter WhatsApp group chats; the WhatsApp channels stay).
--
-- NOT APPLIED BY THE BUILD. Applying it is Trent's call. Until it is, the Chat
-- tab says the chats aren't switched on yet and nothing else changes: every
-- read treats "table missing" as "nothing" (src/lib/chat/data.ts).
--
-- Tables only. Nothing existing is altered. All four are reached only by the
-- server with the service role, after the session has said who is asking:
-- row level security is on with no policies, so the browser can read none.

-- One row per message. The id is made by the phone that sends it, so a
-- message sent twice on a bad connection is stored once.
create table if not exists public.venue_chat_messages (
  id                  uuid primary key,
  venue_id            uuid not null references public.venues(id) on delete cascade,
  author_user_id      uuid not null references public.users(id) on delete cascade,
  -- Set when a promoter wrote it; null for the Luna team.
  author_promoter_id  uuid null references public.promoters(id) on delete set null,
  -- The name shown, settled when it was sent: "Jess M." for a promoter.
  author_name         text not null check (char_length(author_name) between 1 and 60),
  author_kind         text not null check (author_kind in ('promoter', 'team')),
  body                text not null check (char_length(body) between 1 and 1000),
  created_at          timestamptz not null default now(),
  -- Removed by the Luna team: kept for the record, never shown.
  deleted_at          timestamptz null,
  deleted_by          uuid null,
  -- Pinned to the top of the venue's chat by the Luna team.
  pinned_at           timestamptz null,
  pinned_by           uuid null
);

create index if not exists venue_chat_messages_venue_idx on public.venue_chat_messages (venue_id, created_at desc);
create index if not exists venue_chat_messages_author_idx on public.venue_chat_messages (author_user_id, created_at desc);

-- Where somebody is up to in each venue's chat (the unread dot), and when
-- their phone was last told about it (so a busy chat buzzes once, not forty times).
create table if not exists public.venue_chat_reads (
  user_id           uuid not null references public.users(id) on delete cascade,
  venue_id          uuid not null references public.venues(id) on delete cascade,
  last_read_at      timestamptz not null default now(),
  last_notified_at  timestamptz null,
  primary key (user_id, venue_id)
);

-- A promoter's notification switch for one venue's chat. No row = the
-- default: on for the venues they work (preferred or other venues), off for the rest.
create table if not exists public.venue_chat_prefs (
  user_id   uuid not null references public.users(id) on delete cascade,
  venue_id  uuid not null references public.venues(id) on delete cascade,
  notify    boolean not null,
  primary key (user_id, venue_id)
);

-- A promoter the Luna team has muted in every chat: they can read, not post.
create table if not exists public.venue_chat_mutes (
  promoter_id  uuid primary key references public.promoters(id) on delete cascade,
  muted_by     uuid null,
  muted_at     timestamptz not null default now()
);

alter table public.venue_chat_messages enable row level security;
alter table public.venue_chat_reads    enable row level security;
alter table public.venue_chat_prefs    enable row level security;
alter table public.venue_chat_mutes    enable row level security;

revoke all on public.venue_chat_messages from anon, authenticated;
revoke all on public.venue_chat_reads    from anon, authenticated;
revoke all on public.venue_chat_prefs    from anon, authenticated;
revoke all on public.venue_chat_mutes    from anon, authenticated;

comment on table public.venue_chat_messages is
  'Venue chats in the Luna Promoters app: one chat per venue, promoters and the Luna team. deleted_at = removed by the team, never shown. Server only.';
comment on table public.venue_chat_reads is
  'Where each person is up to in each venue chat, and when their phone was last notified. Server only.';
comment on table public.venue_chat_prefs is
  'A person''s notification switch for one venue chat. No row = on for the venues a promoter works, off otherwise. Server only.';
comment on table public.venue_chat_mutes is
  'Promoters muted in every venue chat by the Luna team: they can read, not post. Server only.';
