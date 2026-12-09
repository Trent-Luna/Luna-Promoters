import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Trent, 9 Dec 2026: the no-guest-list-on-Fridays rule must block NEW sign-ups
 * only. Everyone already on a Friday list keeps their pass, their QR and their
 * door check-in.
 *
 * Migration 0063 is the only place the rule is written into the database, so
 * this pins down WHICH functions it may touch. A door, scan or read function
 * that learned about guestlist_closed_days would refuse a guest who is already
 * on the list — the one thing this change must never do.
 *
 * This is a source-level guard (the repo has no database in its test run). The
 * behaviour itself, against real Postgres with the full migration chain, is
 * checked by scripts/pg-check/run.mjs; see docs/guestlist-closed-days.md.
 */
const SQL = readFileSync(resolve(__dirname, '../../supabase/migrations/0063_guestlist_closed_days.sql'), 'utf8')

/** name -> body, for every `create or replace function public.<name>(` in 0063. */
function functions(sql: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /create or replace function public\.(\w+)\s*\(/gi
  const starts: { name: string; at: number }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(sql))) starts.push({ name: m[1], at: m.index })
  starts.forEach((s, i) => {
    out[s.name] = sql.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : sql.length)
  })
  return out
}
// Comments (including the verify SELECTs at the foot of the file) are not code.
const FN = functions(SQL.replace(/--.*$/gm, ''))

/** The only functions 0063 may define. */
const HELPERS = ['guestlist_closed_on', 'guestlist_closed_message', 'next_guestlist_night', 'guestlist_closed_payload']
const NEW_SIGNUP_WRITERS = [
  'register_guest_vd', 'register_guest', 'add_group_guest', 'join_crew', 'add_guest_manual_vd', 'update_guest_registration',
]
const READERS_THAT_ONLY_GAIN_A_FIELD = ['get_promoter_link', 'get_crew']

/** Everything an EXISTING guest touches: scan, door, pass page, crew/group views. */
const EXISTING_GUEST_PATHS = [
  'door_check_in', 'door_check_in_by_token', 'check_in_guest', 'check_in_by_token',
  'door_set_admitted', 'get_registration_by_token', 'get_crew_by_token', 'get_group_members',
  'guestlist_cutoff', 'venue_trades',
]

describe('0063 blocks new sign-ups only; existing guests keep working', () => {
  it('defines nothing outside the helpers, the new-sign-up writers and two readers that gain one field', () => {
    const allowed = new Set([...HELPERS, ...NEW_SIGNUP_WRITERS, ...READERS_THAT_ONLY_GAIN_A_FIELD])
    for (const name of Object.keys(FN)) expect(allowed.has(name), `0063 redefines ${name}`).toBe(true)
  })

  it.each(EXISTING_GUEST_PATHS)('does not redefine %s (door, scan and pass paths stay exactly as they are)', (name) => {
    expect(FN[name]).toBeUndefined()
  })

  it('only the new-sign-up writers call guestlist_closed_on', () => {
    const callers = Object.entries(FN)
      .filter(([name, body]) => !HELPERS.includes(name) && /guestlist_closed_on\s*\(/.test(body))
      .map(([name]) => name)
      .sort()
    expect(callers).toEqual([...NEW_SIGNUP_WRITERS].sort())
  })

  it('the two readers only gain the guestlist_closed_days key (no check, no refusal)', () => {
    for (const name of READERS_THAT_ONLY_GAIN_A_FIELD) {
      expect(FN[name]).toMatch(/guestlist_closed_days/)
      expect(FN[name]).not.toMatch(/guestlist_closed_(on|payload)\s*\(/)
    }
  })

  it('moving or editing an existing registration is refused only when it MOVES onto a closed weekday', () => {
    const body = FN['update_guest_registration']
    const moveBlock = body.indexOf('p_event_date is distinct from v_was')
    const check = body.indexOf('guestlist_closed_on(v_reg.venue_id, p_event_date)')
    const moved = body.indexOf('v_moved := true')
    expect(moveBlock).toBeGreaterThan(-1)
    expect(check).toBeGreaterThan(moveBlock)   // inside the "date changed" branch
    expect(check).toBeLessThan(moved)
    // The details-only update path (same night) has no weekday check before it.
    expect(body.slice(0, moveBlock)).not.toMatch(/guestlist_closed_on/)
  })

  it('the refusal payload is only ever built for a sign-up being made, and sets no status on a registration', () => {
    expect(FN['guestlist_closed_payload']).not.toMatch(/\b(update|insert|delete)\b/i)
    expect(FN['guestlist_closed_on']).not.toMatch(/\b(update|insert|delete)\b/i)
  })

  it('applying the migration changes no data: the column defaults to empty and no row is updated', () => {
    expect(SQL).toMatch(/guestlist_closed_days smallint\[\] not null default '\{\}'/)
    expect(SQL.replace(/--.*$/gm, '')).not.toMatch(/\bupdate\s+public\.venues\b/i)
  })
})
