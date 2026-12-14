/**
 * The check-in that rides along when a guest registration is read with
 * `check_ins(...)`.
 *
 * A registration has at most one check_ins row (check_ins.registration_id is
 * UNIQUE), so the database hands it back as ONE OBJECT, or null when the
 * guest is not in: never a list. Code that treated it as a list broke on the
 * first real scan (14 Dec 2026: Admin > Payouts could not read a week, and
 * Tonight on Admin > Guestlists would have failed from the first guest
 * through the door), because the made-up data it was checked against had
 * lists. This takes whichever shape arrives and always answers a list.
 */
export function checkInRows<T = Record<string, any>>(embedded: unknown): T[] {
  if (Array.isArray(embedded)) return embedded.filter(Boolean) as T[]
  return embedded && typeof embedded === 'object' ? [embedded as T] : []
}
