/**
 * Example data for screenshots of the concierge screens on a laptop with no
 * database. The mock-up's own example (CALILE-SAM, Sam, Calile Hotel), first
 * names only.
 *
 * Only when NODE_ENV is not 'production' AND CONCIERGE_DEMO is 'true'. Next
 * fixes NODE_ENV to 'production' in every production build (next build /
 * next start, and so every Vercel deployment, preview included), so there it
 * is always false whatever else is set.
 */
import type { DashboardData } from './data'
import type { PointsConfig } from './points'

export function conciergeDemo(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.CONCIERGE_DEMO === 'true'
}

export const DEMO_CODE = 'CALILE-SAM'

export const DEMO_CONCIERGE = {
  promoterId: '00000000-0000-4000-8000-000000000001',
  fullName: 'Sam',
  code: DEMO_CODE,
  propertyName: 'Calile Hotel',
  positionTitle: 'Head Concierge',
}

/** Example values so the bar and catalogue have something to show. Not Trent's numbers. */
export const DEMO_CONFIG: PointsConfig = {
  live: true,
  pts_guest_checkin: 40, pts_dining_completed: 60, pts_booth_completed: 100, pts_ticket_paid: 20, pts_guest_signup: 0,
  tier_bronze: 0, tier_silver: 1000, tier_gold: 1800, tier_elite: 3000,
}

export const DEMO_MONTH = { checkedIn: 18, dining: 7, booths: 2, earnedThisMonth: 1240 }

export const DEMO_BALANCE = 1240

export const DEMO_REWARDS = [
  { id: '00000000-0000-4000-8000-0000000000a1', title: 'Dining experience for two', description: 'A set dinner at Ember & Ash, Night Market or Ju Ju', points_cost: 800 },
  { id: '00000000-0000-4000-8000-0000000000a2', title: 'Event tickets', description: 'Two tickets to a Luna event of your choice', points_cost: 1500 },
  { id: '00000000-0000-4000-8000-0000000000a3', title: 'Team dinner', description: 'A dinner for your concierge team', points_cost: 2500 },
]

export const DEMO_ACTIVITY = [
  { name: 'Jayden', what: 'checked in at Eclipse', when: 'Sat, 9:40pm' },
  { name: 'Mia', what: 'booked a table at Ember & Ash', when: 'Fri, 6:15pm' },
  { name: 'Tom', what: 'booked a VIP booth at Su Casa', when: 'Fri, 11:02am' },
  { name: 'Priya', what: 'joined the guest list for Eclipse', when: 'Thu' },
]

export const DEMO_DASHBOARD: DashboardData = {
  firstName: DEMO_CONCIERGE.fullName,
  code: DEMO_CODE,
  propertyName: DEMO_CONCIERGE.propertyName,
  positionTitle: DEMO_CONCIERGE.positionTitle,
  month: DEMO_MONTH,
  balance: DEMO_BALANCE,
  config: DEMO_CONFIG,
  rewards: DEMO_REWARDS,
  activity: DEMO_ACTIVITY,
  open: [],
}

export const DEMO_APPLICATIONS = [
  { id: '00000000-0000-4000-8000-0000000000b1', full_name: 'Alex', email: 'alex@example.com', mobile: '0400 000 000',
    property_name: 'Example Hotel', property_type: 'hotel', position_title: 'Concierge', suburb: 'Brisbane City',
    employer_ok: true, created_at: '2026-12-15T09:00:00Z' },
]

export const DEMO_REDEMPTIONS = [
  { id: '00000000-0000-4000-8000-0000000000c1', concierge: 'Sam', property: 'Calile Hotel', reward: 'Dining experience for two',
    points_cost: 800, status: 'requested' as const, reference: null as string | null, requested_at: '2026-12-14T08:00:00Z' },
]
