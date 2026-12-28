-- Report and block in the venue chats (Trent, 28 Dec 2026). Apple's guideline
-- 1.2 asks for both in any app where people post to each other.
--
-- Tables only; nothing existing is altered. Like 0068, both are reached only
-- by the server with the service role: row level security on, no policies.
-- Apply this BEFORE the code that uses it is live. If it is missing, reads
-- treat it as "no reports, no blocks" (src/lib/chat/data.ts).

-- One row per person per message. The message stays as it was: the Luna team
-- decides whether it goes. The reporter stops seeing it straight away.
create table if not exists public.venue_chat_reports (
  message_id        uuid not null references public.venue_chat_messages(id) on delete cascade,
  reporter_user_id  uuid not null references public.users(id) on delete cascade,
  reason            text not null check (reason in ('abuse', 'sexual', 'spam', 'other')),
  created_at        timestamptz not null default now(),
  -- Set when the Luna team has removed the message or decided to keep it.
  resolved_at       timestamptz null,
  resolved_by       uuid null,
  primary key (message_id, reporter_user_id)
);

create index if not exists venue_chat_reports_open_idx on public.venue_chat_reports (created_at desc) where resolved_at is null;
create index if not exists venue_chat_reports_reporter_idx on public.venue_chat_reports (reporter_user_id, created_at desc);

-- Somebody a promoter has blocked: their messages are hidden from the blocker
-- in every venue chat, and don't buzz the blocker's phone.
create table if not exists public.venue_chat_blocks (
  blocker_user_id  uuid not null references public.users(id) on delete cascade,
  blocked_user_id  uuid not null references public.users(id) on delete cascade,
  -- The name as it was on the message, for the "Blocked" list.
  blocked_name     text not null check (char_length(blocked_name) between 1 and 60),
  created_at       timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id),
  check (blocker_user_id <> blocked_user_id)
);

create index if not exists venue_chat_blocks_blocked_idx on public.venue_chat_blocks (blocked_user_id);

alter table public.venue_chat_reports enable row level security;
alter table public.venue_chat_blocks  enable row level security;

revoke all on public.venue_chat_reports from anon, authenticated;
revoke all on public.venue_chat_blocks  from anon, authenticated;

comment on table public.venue_chat_reports is
  'Venue chat messages reported by a promoter. resolved_at = the Luna team removed or kept the message. Server only.';
comment on table public.venue_chat_blocks is
  'Who has blocked whom in the venue chats: hides the blocked person''s messages from the blocker. Server only.';
