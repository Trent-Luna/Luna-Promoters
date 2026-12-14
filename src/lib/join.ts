/**
 * The public sign-up, Login and after-apply pages in the promoter app's
 * green and black look.
 *
 * Trent, 14 Dec 2026, on the mock-up: "yes put mamacita in the venue. go
 * ahead and build it". The pages stay exactly as they were until promoter pay
 * is switched on (Admin > Payouts), the same switch that turns on the new
 * promoter screens, so nobody is promised money that isn't being paid yet.
 *
 * Every figure a visitor reads comes from the pay settings, never from a
 * number typed into a page: change a rate in Admin > Payouts and the sign-up
 * page says the new one.
 */
import type { PaySettings } from '@/lib/pay/logic'

/** The venues named on the sign-up page, in the order they are read out. */
export const JOIN_VENUES = ['Eclipse', 'AfterDark', 'Su Casa', 'Pump', 'Mamacita'] as const

/** "Eclipse, AfterDark, Su Casa, Pump and Mamacita" */
export function venueSentence(names: readonly string[] = JOIN_VENUES): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export type JoinRole = 'promoter' | 'dj' | 'staff'

/** Anything that isn't DJ or staff applies as a promoter, as the form does. */
export function joinRole(category: string | null | undefined): JoinRole {
  return category === 'dj' || category === 'staff' ? category : 'promoter'
}

/** $1, $1.50, $75: whole dollars lose the cents. */
export function dollars(cents: number): string {
  const c = Math.max(0, Math.round(cents))
  return c % 100 === 0 ? `$${c / 100}` : `$${(c / 100).toFixed(2)}`
}

export interface JoinDeal {
  /** "$1–$2", or "$1" when every tier pays the same. Null when nothing is paid per guest. */
  perGuest: string | null
  /** The biggest single-night bonus: "+$75" at 50 through the door. */
  bonus: { amount: string; at: number } | null
  /** Share of a prepaid booth booked with the promoter's code. 0 = none. */
  boothPct: number
  /** How much more credit is worth than cash, in percent. 0 = no credit option. */
  creditBonusPct: number
  /** Cash under this rolls into the next week. Null when there is no minimum. */
  minCash: string | null
  earn: Record<JoinRole, boolean>
}

export function joinDeal(s: PaySettings): JoinDeal {
  const rates = Object.values(s.rateCents).filter(c => Number.isFinite(c) && c > 0)
  const lo = rates.length ? Math.min(...rates) : 0
  const hi = rates.length ? Math.max(...rates) : 0
  const top = [...s.milestones].filter(m => m.at > 0 && m.cents > 0).sort((a, b) => b.at - a.at)[0] ?? null
  return {
    perGuest: !rates.length ? null : lo === hi ? dollars(lo) : `${dollars(lo)}–${dollars(hi)}`,
    bonus: top ? { amount: `+${dollars(top.cents)}`, at: top.at } : null,
    boothPct: s.boothPct > 0 ? s.boothPct : 0,
    creditBonusPct: s.creditBonusPct > 0 ? s.creditBonusPct : 0,
    minCash: s.minCashCents > 0 ? dollars(s.minCashCents) : null,
    earn: { promoter: !!s.earn.promoter, dj: !!s.earn.dj, staff: !!s.earn.staff },
  }
}

export interface DealTile { num: string; short: string; long: string; tiny: string }

/** The headline numbers, in the order they are shown. A rule that is off has no tile. */
export function dealTiles(d: JoinDeal): DealTile[] {
  const out: DealTile[] = []
  if (d.perGuest) out.push({
    num: d.perGuest, tiny: 'per guest in',
    short: 'per guest through the door', long: 'for every guest of yours through the door',
  })
  if (d.bonus) out.push({
    num: d.bonus.amount, tiny: `${d.bonus.at}-guest night`,
    short: `when ${d.bonus.at} walk in on one night`, long: `bonus when ${d.bonus.at} walk in on one night`,
  })
  if (d.boothPct) out.push({
    num: `${d.boothPct}%`, tiny: 'on booths',
    short: 'of booths on your code', long: 'of every booth booked with your code',
  })
  return out
}

/** What follows "Paid every Monday." */
export function payLine(d: JoinDeal): string {
  return d.creditBonusPct
    ? `Cash to your bank, or take venue credit worth ${d.creditBonusPct}% more.`
    : 'Cash to your bank.'
}

/** The small print under it, so the minimum is never a surprise on a Monday. */
export function minCashLine(d: JoinDeal): string | null {
  return d.minCash ? `Cash goes out once you're owed ${d.minCash}. Anything under that rolls into the next week.` : null
}

/** Whether this role is shown the money. Staff sign up through the same form and are not. */
export function showsDeal(d: JoinDeal, role: JoinRole): boolean {
  return d.earn[role] && dealTiles(d).length > 0
}

export interface JoinCopy {
  pill: string
  /** Two lines; the second is the lime one. */
  title: [string, string]
  sub: string
  formTitle: string
  formNote: string
}

export function joinCopy(d: JoinDeal, role: JoinRole): JoinCopy {
  const venues = venueSentence()
  if (role === 'staff') {
    return {
      pill: 'Luna Group staff',
      title: ['Luna Group', 'staff sign-up'],
      sub: 'For Luna Group team members. Register your details to get set up in the Luna Group system.',
      formTitle: 'Sign up',
      formNote: 'Two minutes. A person at Luna Group reads every one.',
    }
  }
  const paid = showsDeal(d, role)
  if (role === 'dj') {
    return {
      pill: 'Luna Group DJs',
      title: paid ? ['Bring the crowd.', 'Get paid.'] : ['Luna Group', 'DJ sign-up'],
      sub: paid
        ? `Put your crowd on the guest list at ${venues}. You earn for every one who walks in.`
        : 'For Luna Group DJs. Register your details to get set up in the Luna Group system.',
      formTitle: paid ? 'Apply' : 'Sign up',
      formNote: 'Two minutes. A person at Luna Group reads every one.',
    }
  }
  return {
    pill: 'Taking applications now',
    title: paid ? ['Bring the crowd.', 'Get paid.'] : ['Bring', 'the crowd.'],
    sub: paid
      ? `Put your friends on the guest list at ${venues}. You earn for every one who walks in.`
      : `Put your friends on the guest list at ${venues}.`,
    formTitle: 'Apply',
    formNote: 'Two minutes. A person at Luna Group reads every one.',
  }
}

/** Where each role applies. The path works on every host the site answers on. */
export function applyPath(role: JoinRole): string {
  return `/memberships/${role}`
}

/** Carries the admin preview from one page to the next, and nothing else. */
export function withPreview(path: string, previewing: boolean): string {
  if (!previewing) return path
  return `${path}${path.includes('?') ? '&' : '?'}preview=1`
}
