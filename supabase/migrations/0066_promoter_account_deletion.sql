-- Delete my account, for promoters (the Luna Promoters iPhone app: Apple
-- requires it wherever people can create an account). Trent, 14 Dec 2026:
-- remove the login, contact details, bank details and CRM record; keep the
-- guest list history and past payouts with the name taken off.
--
-- NOT APPLIED BY THE BUILD. Applying it is Trent's call, and it is also the
-- switch: until it is applied the app shows no Delete card and refuses the
-- action (src/lib/account-deletion.ts asks promoter_account_deletion_ready).
--
-- A deleted promoter keeps their row (the door's records and payouts hang
-- off it) with everything personal overwritten. Their email becomes
-- deleted-<id>@deleted.invalid, which is how the rest of the app tells.
--
-- 1. THE CRM SYNC MUST NOT BE SENT THE EMPTIED ROW. Every change to a
--    promoter is queued for the Luna CRM. Left alone, deleting an account
--    would queue "Deleted Promoter" with a made-up address, and the CRM
--    would either overwrite the person's contact with rubbish or add a new
--    rubbish contact. This is the same function as before with one line
--    added: a deleted promoter is never queued. Removing the person's
--    existing CRM contact is done in the CRM (found by this promoter's id,
--    source "promoter_os").

create or replace function crm_sync.trg_promoters()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'crm_sync'
as $function$
begin
  if new.email::text like '%@deleted.invalid' then return new; end if;
  perform crm_sync.enqueue('promoter', new.id, crm_sync.promoter_payload(new));
  return new;
exception when others then return new;
end;
$function$;

-- 2. The switch the app looks for.
create or replace function public.promoter_account_deletion_ready()
 returns boolean
 language sql
 stable
as $$ select true $$;

comment on function public.promoter_account_deletion_ready() is
  'Present once migration 0066 is applied: the promoter app only offers Delete my account when this answers true.';
