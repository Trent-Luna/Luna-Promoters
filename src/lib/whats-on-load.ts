import { RESERVATIONS } from './venue-theme'
import { parseWeek, type Week } from './whats-on'

/**
 * This week at every Luna venue, read from Reservations: the public feed the
 * Luna VIP app's "This week" uses (luna-bookings-app1
 * src/app/api/on/this-week/route.ts). Nothing about anybody is in it.
 *
 * Held for five minutes (the feed holds itself for five at the edge too), and
 * given four seconds: a What's On tab that waits on another app must still
 * load. Null when it can't be read, and the tab shows each club's page instead.
 */
export async function loadThisWeek(): Promise<Week | null> {
  try {
    const res = await fetch(`${RESERVATIONS}/api/on/this-week`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return null
    return parseWeek(await res.json())
  } catch {
    return null
  }
}
