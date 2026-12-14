-- 0064 — Promoter pay: each promoter's bank details and ABN. (NOT APPLIED)
--
-- Trent, 14 Dec 2026: "can we build in the abillity for them to put their
-- bank details and abn in?" Cash is paid by bank transfer on Monday, so the
-- promoter enters where it goes, and their ABN (or says they have none).
--
-- NOT applied to any database. Applying it is Trent's call. Until it is, and
-- until PROMOTER_BANK_KEY is set, the app says bank details can't be saved
-- yet and stores nothing.
--
-- The BSB and account number are never stored readable. The app seals them
-- (AES-256-GCM, key PROMOTER_BANK_KEY held only by the server) and this table
-- keeps the sealed text plus the last three digits for "ending 123". A copy
-- of the database on its own cannot show an account number.
--
-- Additive only, safe to run twice, touches no existing table.

create table if not exists public.promoter_pay_details (
  promoter_id   uuid primary key references public.promoters(id) on delete cascade,
  account_name  text not null check (char_length(account_name) between 2 and 60),
  bank_sealed   text not null,                       -- BSB + account number, sealed by the app
  account_tail  text not null check (account_tail ~ '^[0-9]{3}$'),
  -- An ABN is public (abr.business.gov.au), so it is kept as given: 11 digits.
  abn           text null check (abn ~ '^[0-9]{11}$'),
  -- has: quoted above. none: the promoter says they don't have one.
  abn_status    text not null check (abn_status in ('has','none')),
  updated_at    timestamptz not null default now(),
  check ((abn_status = 'has') = (abn is not null))
);

-- Nobody reads or writes this through the API as themselves: no policy for
-- promoters at all. The app reads and writes it with the service role, after
-- checking who is asking (a promoter: their own row, shown masked; an admin:
-- the week's bank run). Admins may read the sealed rows, which are no use
-- without the server's key.
alter table public.promoter_pay_details enable row level security;

drop policy if exists pay_details_admin_read on public.promoter_pay_details;
create policy pay_details_admin_read on public.promoter_pay_details for select using (public.is_admin());

revoke all on public.promoter_pay_details from anon;

comment on table public.promoter_pay_details is 'Where a promoter is paid cash, and their ABN. BSB and account number are sealed by the app (PROMOTER_BANK_KEY); only the last three digits are readable here.';
