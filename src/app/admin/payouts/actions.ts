'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getSession, hasRole } from '@/lib/auth'
import { createServiceClient } from '@/lib/supabase/server'
import { buildAdminWeek } from '@/lib/pay/admin'
import { loadSettings } from '@/lib/pay/data'
import { cleanMilestones, creditPoints, rowFromSettings, type PaySettings } from '@/lib/pay/logic'
import { sendVipCredit, vipLinked } from '@/lib/pay/vip'
import { sweepDeletedBankDetails } from '@/lib/account-deletion'

/** Every action here is an admin's. The service-role client is only made after this passes. */
async function admin() {
  const s = await getSession()
  if (!s || !hasRole(s, 'admin')) throw new Error('Not authorised')
  return { s, db: createServiceClient() }
}

const back = (week: string, note: string) => redirect(`/admin/payouts?week=${week}&note=${encodeURIComponent(note)}`)
const cents = (v: FormDataEntryValue | null, d: number) => {
  const n = Math.round(Number(String(v ?? '').replace(/[$,\s]/g, '')) * 100)
  return Number.isFinite(n) && n >= 0 ? n : d
}
const whole = (v: FormDataEntryValue | null, d: number, min: number, max: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d
}

/** Switch promoter pay on or off. Off: promoters see the dashboard they had before. */
export async function setLive(formData: FormData) {
  const { s, db } = await admin()
  if (!(await loadSettings(db)).ready) back(String(formData.get('week') || ''), "Promoter pay isn't set up on the database yet.")
  const live = formData.get('live') === '1'
  await db.from('promoter_pay_settings').update({ live, updated_at: new Date().toISOString(), updated_by: s.userId }).eq('id', 1)
  revalidatePath('/admin/payouts'); revalidatePath('/promoter')
  back(String(formData.get('week') || ''), live ? 'Promoter pay is on. Promoters now see the new app.' : 'Promoter pay is off. Promoters see the old dashboard.')
}

/** Save the rates and rules. A week already under way keeps the rates it started with. */
export async function saveRates(formData: FormData) {
  const { s, db } = await admin()
  const state = await loadSettings(db)
  if (!state.ready) back(String(formData.get('week') || ''), "Promoter pay isn't set up on the database yet, so nothing was saved.")
  const cur = state.settings
  const ms = cleanMilestones([1, 2, 3].map(i => ({ at: Number(formData.get(`m${i}_at`)), cents: cents(formData.get(`m${i}_amount`), 0) })))
  const next: PaySettings = {
    ...cur,
    rateCents: {
      bronze: Math.min(5000, cents(formData.get('rate_bronze'), cur.rateCents.bronze)),
      silver: Math.min(5000, cents(formData.get('rate_silver'), cur.rateCents.silver)),
      gold: Math.min(5000, cents(formData.get('rate_gold'), cur.rateCents.gold)),
      elite: Math.min(5000, cents(formData.get('rate_elite'), cur.rateCents.elite)),
    },
    milestones: ms,
    boothPct: Math.min(50, Math.max(0, Number(formData.get('booth_pct')) || 0)),
    creditBonusPct: whole(formData.get('credit_bonus_pct'), cur.creditBonusPct, 0, 200),
    minCashCents: cents(formData.get('min_cash'), cur.minCashCents),
    signupGapMinutes: whole(formData.get('signup_gap_minutes'), cur.signupGapMinutes, 0, 1440),
    tierWindowDays: whole(formData.get('tier_window_days'), cur.tierWindowDays, 7, 90),
    earn: { promoter: formData.get('earn_promoters') === 'on', dj: formData.get('earn_djs') === 'on', staff: formData.get('earn_staff') === 'on' },
    creditAsVipPoints: formData.get('credit_as_vip_points') === 'on',
    vipPointsPerDollar: whole(formData.get('vip_points_per_dollar'), cur.vipPointsPerDollar, 1, 1000),
  }
  const { live: _live, ...row } = rowFromSettings(next) as Record<string, unknown> & { live: unknown }
  const { error } = await db.from('promoter_pay_settings').update({ ...row, updated_at: new Date().toISOString(), updated_by: s.userId }).eq('id', 1)
  revalidatePath('/admin/payouts')
  back(String(formData.get('week') || ''), error ? "The rates couldn't be saved." : 'Rates saved. They apply from next Monday; a week already under way keeps its rates.')
}

/**
 * Approve a finished week: freeze what each promoter earned and how they are
 * paid. Worked out again here on the server, never taken from the page.
 */
export async function approveWeek(formData: FormData) {
  const { s, db } = await admin()
  const pay = await loadSettings(db)
  const w = await buildAdminWeek(db, pay.settings, String(formData.get('week') || ''))
  if (!pay.ready) back(w.weekStart, "Promoter pay isn't set up on the database yet.")
  if (!w.finished) back(w.weekStart, "This week isn't over yet. It can be approved from Monday.")
  if (w.approved) back(w.weekStart, 'This week is already approved.')
  // A week approved without its booths would under-pay, and approval is final:
  // it only goes ahead when the admin says outright to leave booths out.
  if (!w.boothsAvailable && formData.get('without_booths') !== '1') {
    back(w.weekStart, "Booths couldn't be read from Reservations, so nothing was approved. Try again in a minute.")
  }

  const now = new Date().toISOString()
  const rows = w.lines.filter(l => l.payout.baseCents > 0).map(l => ({
    promoter_id: l.promoter.id,
    week_start: w.weekStart,
    heads: l.week.heads,
    heads_cents: l.week.headsCents,
    milestones_cents: l.week.milestonesCents,
    booths_cents: l.week.boothsCents,
    total_cents: l.week.totalCents,
    carried_in_cents: l.carriedCents,
    pay_as: l.choice,
    pay_cents: l.payout.payCents,
    status: l.payout.rolls ? 'rolled' : 'approved',
    vip_points: l.choice === 'credit' && w.settings.creditAsVipPoints ? creditPoints(l.payout.payCents, w.settings) : null,
    detail: {
      tier: l.tier,
      nights: l.week.nights.filter(n => n.inCount > 0).map(n => ({ night: n.night, in: n.inCount, heads_cents: n.headsCents, milestones_cents: n.milestonesCents })),
      booths: l.week.booths.filter(b => b.earned).map(b => ({ reference: b.reference, prepaid_cents: b.prepaidCents, cents: b.cents })),
    },
    approved_by: s.userId,
    approved_at: now,
  }))
  if (rows.length) {
    const { error } = await db.from('promoter_payouts').upsert(rows, { onConflict: 'promoter_id,week_start', ignoreDuplicates: true })
    if (error) back(w.weekStart, "The week couldn't be approved. Nothing was changed.")
    // What rolled over from earlier weeks now lives in this week's rows.
    const carriedIds = w.lines.filter(l => l.carriedCents > 0).map(l => l.promoter.id)
    for (let i = 0; i < carriedIds.length; i += 100) {
      await db.from('promoter_payouts').update({ status: 'carried' })
        .eq('status', 'rolled').lt('week_start', w.weekStart).in('promoter_id', carriedIds.slice(i, i + 100))
    }
  }
  await db.from('promoter_pay_weeks').upsert(
    { week_start: w.weekStart, rates: rowFromSettings(w.settings), status: 'approved', approved_by: s.userId, approved_at: now },
    { onConflict: 'week_start' },
  )
  revalidatePath('/admin/payouts'); revalidatePath('/promoter/earnings')
  back(w.weekStart, `Week approved: ${rows.length} ${rows.length === 1 ? 'promoter' : 'promoters'}.`)
}

type Settle = 'paid' | 'sent' | 'no_member' | 'not_verified' | 'failed' | 'skipped'

/** Pay one approved line. Cash: mark it paid. Credit: add the points in the Luna VIP app, then mark it paid. */
async function settleOne(db: ReturnType<typeof createServiceClient>, id: string, settings: PaySettings, byHand = false): Promise<Settle> {
  const { data: p } = await db.from('promoter_payouts').select('*').eq('id', id).maybeSingle()
  if (!p || p.status !== 'approved') return 'skipped'
  const now = new Date().toISOString()
  const asPoints = p.pay_as === 'credit' && !!p.vip_points && settings.creditAsVipPoints
  // Points are only ever marked paid when the VIP app says it added them, or
  // when an admin says outright that the credit was issued by hand.
  if (asPoints && !byHand && !vipLinked()) return 'failed'
  if (asPoints && !byHand) {
    const { data: who } = await db.from('promoters').select('email').eq('id', p.promoter_id).maybeSingle()
    const a = await sendVipCredit({ promoterId: p.promoter_id, weekStart: p.week_start, email: who?.email ?? '', points: p.vip_points, creditCents: p.pay_cents })
    if (a.status === 'sent') {
      await db.from('promoter_payouts').update({ status: 'paid', paid_at: now, vip_status: 'sent', vip_ref: a.ref ?? null, vip_sent_at: now }).eq('id', id).eq('status', 'approved')
      return 'sent'
    }
    const st = a.status === 'off' ? 'failed' : a.status
    await db.from('promoter_payouts').update({ vip_status: st }).eq('id', id).eq('status', 'approved')
    return st
  }
  // Cash, credit that isn't paid as points, or credit an admin issued by hand.
  await db.from('promoter_payouts').update({ status: 'paid', paid_at: now }).eq('id', id).eq('status', 'approved')
  // Bank details kept for a deleted account go once nothing is owed to it.
  if (p.pay_as === 'cash') await sweepDeletedBankDetails(db)
  return 'paid'
}

export async function settle(formData: FormData) {
  const { db } = await admin()
  const week = String(formData.get('week') || '')
  const settings = (await loadSettings(db)).settings
  const r = await settleOne(db, String(formData.get('id') || ''), settings, formData.get('by_hand') === '1')
  revalidatePath('/admin/payouts'); revalidatePath('/promoter/earnings')
  back(week, {
    paid: 'Marked as paid.', sent: 'Points added in the Luna VIP app.', skipped: 'Nothing to pay on that line.',
    no_member: "No Luna VIP account under that promoter's email. They need to join the Luna VIP app with the same email; then press Send points again.",
    not_verified: "That promoter's Luna VIP account hasn't confirmed its email. Once they have, press Send points again.",
    failed: "The Luna VIP app couldn't be reached, so no points were added. Try again.",
  }[r])
}

/** Send every approved credit line in the week to the Luna VIP app. */
export async function sendAllPoints(formData: FormData) {
  const { db } = await admin()
  const week = String(formData.get('week') || '')
  const settings = (await loadSettings(db)).settings
  if (!settings.creditAsVipPoints || !vipLinked()) back(week, "The Luna VIP link isn't connected, so no points were sent.")
  const { data } = await db.from('promoter_payouts').select('id').eq('week_start', week).eq('status', 'approved').eq('pay_as', 'credit')
  const tally: Record<string, number> = {}
  for (const row of data ?? []) {
    const r = await settleOne(db, row.id, settings)
    tally[r] = (tally[r] ?? 0) + 1
  }
  revalidatePath('/admin/payouts'); revalidatePath('/promoter/earnings')
  const miss = (tally.no_member ?? 0) + (tally.not_verified ?? 0)
  back(week, `${tally.sent ?? 0} sent.${miss ? ` ${miss} waiting on a Luna VIP account.` : ''}${tally.failed ? ` ${tally.failed} couldn't be sent; try again.` : ''}`)
}

/** Mark every approved cash line in the week as paid, after the bank run. */
export async function markCashPaid(formData: FormData) {
  const { db } = await admin()
  const week = String(formData.get('week') || '')
  const { data } = await db.from('promoter_payouts').update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('week_start', week).eq('status', 'approved').eq('pay_as', 'cash').select('id')
  // Bank details kept for deleted accounts go once nothing is owed to them.
  await sweepDeletedBankDetails(db)
  revalidatePath('/admin/payouts'); revalidatePath('/promoter/earnings')
  back(week, `${(data ?? []).length} cash ${(data ?? []).length === 1 ? 'payout' : 'payouts'} marked as paid.`)
}
