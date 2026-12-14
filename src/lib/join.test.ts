import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, type PaySettings } from '@/lib/pay/logic'
import {
  applyPath, dealTiles, dollars, joinCopy, joinDeal, joinRole, minCashLine, payLine, showsDeal,
  venueSentence, withPreview, JOIN_VENUES,
} from './join'

const settings = (over: Partial<PaySettings> = {}): PaySettings => ({ ...DEFAULT_SETTINGS, ...over })

describe('the venues on the sign-up page', () => {
  it('names Mamacita with the other four', () => {
    expect(JOIN_VENUES).toContain('Mamacita')
    expect(venueSentence()).toBe('Eclipse, AfterDark, Su Casa, Pump and Mamacita')
  })
  it('reads naturally at any length', () => {
    expect(venueSentence([])).toBe('')
    expect(venueSentence(['Pump'])).toBe('Pump')
    expect(venueSentence(['Pump', 'Mamacita'])).toBe('Pump and Mamacita')
  })
})

describe('money on the sign-up page', () => {
  it('drops the cents from whole dollars only', () => {
    expect(dollars(100)).toBe('$1')
    expect(dollars(150)).toBe('$1.50')
    expect(dollars(7500)).toBe('$75')
    expect(dollars(-5)).toBe('$0')
  })

  it('reads the deal Trent set, from the settings', () => {
    const d = joinDeal(settings())
    expect(d.perGuest).toBe('$1–$2')
    expect(d.bonus).toEqual({ amount: '+$75', at: 50 })
    expect(d.boothPct).toBe(5)
    expect(d.creditBonusPct).toBe(50)
    expect(d.minCash).toBe('$20')
    expect(d.earn).toEqual({ promoter: true, dj: true, staff: false })
    expect(dealTiles(d).map(t => t.num)).toEqual(['$1–$2', '+$75', '5%'])
    expect(payLine(d)).toBe('Cash to your bank, or take venue credit worth 50% more.')
    expect(minCashLine(d)).toBe("Cash goes out once you're owed $20. Anything under that rolls into the next week.")
  })

  it('follows a change made in Admin > Payouts', () => {
    const d = joinDeal(settings({
      rateCents: { bronze: 200, silver: 200, gold: 200, elite: 200 },
      milestones: [{ at: 30, cents: 5000 }],
      boothPct: 10, creditBonusPct: 25, minCashCents: 5000,
    }))
    expect(d.perGuest).toBe('$2')
    expect(d.bonus).toEqual({ amount: '+$50', at: 30 })
    expect(dealTiles(d)[1].short).toBe('when 30 walk in on one night')
    expect(dealTiles(d)[2].num).toBe('10%')
    expect(payLine(d)).toContain('25% more')
    expect(minCashLine(d)).toContain('$50')
  })

  it('never advertises a rule that is switched off', () => {
    const d = joinDeal(settings({ milestones: [], boothPct: 0, creditBonusPct: 0, minCashCents: 0 }))
    expect(dealTiles(d).map(t => t.num)).toEqual(['$1–$2'])
    expect(payLine(d)).toBe('Cash to your bank.')
    expect(minCashLine(d)).toBeNull()
    const none = joinDeal(settings({
      rateCents: { bronze: 0, silver: 0, gold: 0, elite: 0 }, milestones: [], boothPct: 0,
    }))
    expect(none.perGuest).toBeNull()
    expect(dealTiles(none)).toEqual([])
    expect(showsDeal(none, 'promoter')).toBe(false)
  })
})

describe('who is shown the money', () => {
  const d = joinDeal(settings())
  it('promoters and DJs are, staff are not', () => {
    expect(showsDeal(d, 'promoter')).toBe(true)
    expect(showsDeal(d, 'dj')).toBe(true)
    expect(showsDeal(d, 'staff')).toBe(false)
  })
  it('staff get a plain sign-up with no pay pitch in it', () => {
    const c = joinCopy(d, 'staff')
    expect(c.title.join(' ')).toBe('Luna Group staff sign-up')
    expect(`${c.sub} ${c.title.join(' ')}`).not.toMatch(/paid|earn|\$/i)
  })
  it('promoters get the headline and the five venues', () => {
    const c = joinCopy(d, 'promoter')
    expect(c.title).toEqual(['Bring the crowd.', 'Get paid.'])
    expect(c.sub).toContain('Eclipse, AfterDark, Su Casa, Pump and Mamacita')
  })
  it('a role that has been switched off loses the promise', () => {
    const off = joinDeal(settings({ earn: { promoter: true, dj: false, staff: false } }))
    const c = joinCopy(off, 'dj')
    expect(c.title.join(' ')).not.toMatch(/paid/i)
    expect(c.sub).not.toMatch(/earn/i)
    const noPromoter = joinDeal(settings({ earn: { promoter: false, dj: true, staff: false } }))
    expect(joinCopy(noPromoter, 'promoter').sub).not.toMatch(/earn/i)
  })
})

describe('links between the pages', () => {
  it('sends each role to its own form', () => {
    expect(joinRole('dj')).toBe('dj')
    expect(joinRole('staff')).toBe('staff')
    expect(joinRole('close_friend')).toBe('promoter')
    expect(joinRole(undefined)).toBe('promoter')
    expect(applyPath('promoter')).toBe('/memberships/promoter')
    expect(applyPath('dj')).toBe('/memberships/dj')
  })
  it('carries the preview only while previewing', () => {
    expect(withPreview('/login', false)).toBe('/login')
    expect(withPreview('/login', true)).toBe('/login?preview=1')
    expect(withPreview('/login?mode=signup', true)).toBe('/login?mode=signup&preview=1')
  })
})
