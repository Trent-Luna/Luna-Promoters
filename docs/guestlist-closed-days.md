# Guest list closed on chosen weekdays (migration 0063)

`venues.guestlist_closed_days smallint[]` lists weekdays (Postgres `extract(dow)`: 0 Sun … 5 Fri, 6 Sat) with **no guest list although the venue trades**. Empty = guest list every trading night. Separate from `trading_days` and `blackout_dates`, which say the venue is shut.

- **Applying 0063 changes nothing** (no values set). The After Dark switch is `supabase/post-merge/guestlist_closed_days_afterdark.sql`, run on purpose.
- **Blocks new sign-ups only**: `register_guest_vd` (promoter links, public form, occasion pages, CRM route; `register_guest_party` wraps it), `register_guest`, `join_crew`, `add_group_guest`, and staff `add_guest_manual_vd` / `update_guest_registration` (a *move* onto the day) unless staff tick "add anyway" (`p_override`).
- **Never touched**: `door_check_in`, `door_check_in_by_token`, `check_in_guest`, `check_in_by_token`, `get_registration_by_token`, `get_crew_by_token`, `get_group_members`, QR tokens, pass pages. Anyone already on a closed night keeps their pass and is admitted at the door.
- Tests: `src/lib/guestlist-closed-existing.test.ts` (guards which functions 0063 may define) and `scripts/pg-check/guestlist-closed.mjs` (real Postgres via PGlite, 25 checks).
