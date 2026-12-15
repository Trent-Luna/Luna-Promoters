/**
 * The admin side and the promoter side, for a login that is both.
 *
 * Trent, 15 Dec 2026: "can i have the ability to switch between the admin
 * side and the promoter side on the app". His login is an admin and a
 * promoter with his own promoter record, so both sides are his own: the
 * promoter side is his own guests and earnings, not "View as" someone else.
 *
 * The side last switched to is kept in a cookie, so the app opens where it
 * was left: /dashboard (the app's start page) reads it. It only ever picks
 * between two places the login can already reach. It grants nothing: every
 * page still checks the session's roles itself.
 *
 * Pure: no Next, no Supabase, so the rules are tested on their own.
 */

export type Side = 'admin' | 'promoter'

export const SIDE_COOKIE = 'lp_side'

/** A year. Long enough that the app keeps opening on the side last chosen. */
export const SIDE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

const SIDE_PATH: Record<Side, string> = { admin: '/admin', promoter: '/promoter' }

export function sidePath(side: Side): string {
  return SIDE_PATH[side]
}

/** Anything else (an old value, a hand-typed one) is no side at all. */
export function parseSide(value: string | null | undefined): Side | null {
  return value === 'admin' || value === 'promoter' ? value : null
}

/** Can this login use this side? The promoter side needs a promoter record of their own. */
export function canUseSide(roles: readonly string[], promoterId: string | null, side: Side): boolean {
  if (side === 'admin') return roles.includes('admin')
  return roles.includes('promoter') && !!promoterId
}

/** Both sides are theirs, so the switch is shown. */
export function hasBothSides(roles: readonly string[], promoterId: string | null): boolean {
  return canUseSide(roles, promoterId, 'admin') && canUseSide(roles, promoterId, 'promoter')
}

/**
 * Where the app opens. A login with both sides that last switched to the
 * promoter side opens on it; everyone else opens where they always have.
 */
export function openingPath(
  roles: readonly string[],
  promoterId: string | null,
  cookie: string | null | undefined,
  usualHome: string,
): string {
  const side = parseSide(cookie)
  if (side && hasBothSides(roles, promoterId)) return sidePath(side)
  return usualHome
}
