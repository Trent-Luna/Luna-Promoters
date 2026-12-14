-- No guest list at After Dark on Fridays.
--
-- Trent, 9 Dec 2026: "lets just turn off guest list in general on fridays".
--
-- Run by hand AFTER migration 0063_guestlist_closed_days.sql is applied. It is
-- kept out of the migration on purpose: applying 0063 changes nothing, and
-- this switch is flipped deliberately.
--
-- Only the 'eclipse-afterdark' row. 'eclipse' (a separate row, trades
-- Fri/Sat/Sun) is not touched. After Dark still trades Fridays (trading_days
-- {5,6}); only its guest list is off. Weekday numbers are extract(dow):
-- 0 Sun … 5 Fri, 6 Sat.
--
-- Guests already registered for a Friday keep their passes; this only stops
-- new sign-ups (and staff adds without the override tick).

update public.venues set guestlist_closed_days = '{5}' where slug = 'eclipse-afterdark';

-- Check: expect exactly one row, eclipse-afterdark | {5,6} | {5}
-- select slug, trading_days, guestlist_closed_days from public.venues where guestlist_closed_days <> '{}';

-- Revert (guest list back on for every After Dark trading night):
-- update public.venues set guestlist_closed_days = '{}' where slug = 'eclipse-afterdark';
