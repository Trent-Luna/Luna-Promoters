import { describe, expect, it } from 'vitest'
import {
  DELETED_NAME, deletePromoterAccount, deletionReady, emptiedPromoter, isDeletedEmail, loadOutstanding,
  sweepDeletedBankDetails, type LoginCloser,
} from './account-deletion'

const PID = '11111111-2222-4333-8444-555555555555'
const UID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'

/** A small stand-in for the database: tables in memory, the handful of calls the deletion makes. */
function fakeDb(seed: Record<string, any[]>, o: { failUpdate?: boolean; rpc?: any; missing?: string[] } = {}) {
  const T: Record<string, any[]> = JSON.parse(JSON.stringify(seed))
  const log: string[] = []
  const get = (row: any, path: string) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), row)
  class Q {
    f: ((r: any) => boolean)[] = []
    op: any = null
    constructor(public t: string) {}
    select() { return this }
    eq(k: string, v: any) { this.f.push(r => get(r, k) === v); return this }
    in(k: string, v: any[]) { this.f.push(r => v.includes(get(r, k))); return this }
    like(k: string, pat: string) { const end = pat.replace(/^%/, ''); this.f.push(r => String(get(r, k) ?? '').endsWith(end)); return this }
    update(v: any) { this.op = ['update', v]; return this }
    delete() { this.op = ['delete']; return this }
    insert(v: any) { this.op = ['insert', v]; return this }
    run() {
      if (o.missing?.includes(this.t)) return { data: null, error: { message: `relation ${this.t} does not exist` } }
      const rows = (T[this.t] ?? []).filter(r => this.f.every(fn => fn(r)))
      if (!this.op) return { data: rows, error: null }
      if (this.op[0] === 'update') {
        if (o.failUpdate && this.t === 'promoters') return { data: null, error: { message: 'boom' } }
        rows.forEach(r => Object.assign(r, this.op[1])); log.push(`update ${this.t} ${rows.length}`); return { data: rows, error: null }
      }
      if (this.op[0] === 'delete') { T[this.t] = (T[this.t] ?? []).filter(r => !rows.includes(r)); log.push(`delete ${this.t} ${rows.length}`); return { data: rows, error: null }
      }
      ;(T[this.t] ??= []).push(this.op[1]); log.push(`insert ${this.t}`); return { data: [this.op[1]], error: null }
    }
    maybeSingle() { const r = this.run(); return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error }) }
    then(res: any, rej: any) { return Promise.resolve(this.run()).then(res, rej) }
  }
  const db: any = { from: (t: string) => new Q(t), rpc: async () => (o.rpc === undefined ? { data: null, error: { message: 'no such function' } } : { data: o.rpc, error: null }) }
  return { db, T, log }
}

const promoter = (over: any = {}) => ({
  id: PID, user_id: UID, is_house: false, full_name: 'Mia Tran', email: 'mia@example.com', mobile: '0400000001',
  date_of_birth: '2000-05-05', instagram: '@mia', tiktok: 'mia', facebook: 'mia', suburb: 'Newstead', signup_ip: '1.2.3.4',
  promoter_code: 'mia42', marketing_consent: true, status: 'approved', current_tier: 'gold', ...over,
})
const seed = (over: Record<string, any[]> = {}) => ({
  promoters: [promoter()],
  promoter_push_devices: [{ id: 'd1', promoter_id: PID }, { id: 'd2', promoter_id: 'someone-else' }],
  promoter_pay_choices: [{ promoter_id: PID, week_start: '2026-12-07', pay_as: 'cash' }],
  promoter_pay_details: [{ promoter_id: PID, account_name: 'Mia Tran', bank_sealed: 'b1.x', account_tail: '456', abn: null, promoters: { email: 'mia@example.com' } }],
  promoter_payouts: [],
  admin_notes: [{ id: 'n1', promoter_id: PID, note: 'Great on Fridays' }],
  audit_logs: [],
  guest_registrations: [{ id: 'r1', promoter_id: PID }],
  ...over,
})
const closer = (remove: boolean, empty = true) => {
  const calls: string[] = []
  const login: LoginCloser = {
    remove: async id => { calls.push(`remove ${id}`); return remove },
    empty: async (id, email) => { calls.push(`empty ${id} ${email}`); return empty },
  }
  return { login, calls }
}

describe('what a deleted promoter is left as', () => {
  it('says nothing about the person and is unique to them', () => {
    const e = emptiedPromoter(PID)
    expect(e.full_name).toBe(DELETED_NAME)
    expect(e.email).toBe(`deleted-${PID}@deleted.invalid`)
    expect(e.mobile).toBe(`deleted-${PID}`)
    expect(e.promoter_code).toBeNull()
    expect(e.user_id).toBeNull()
    expect(e.marketing_consent).toBe(false)
    expect(isDeletedEmail(e.email)).toBe(true)
    expect(isDeletedEmail('mia@example.com')).toBe(false)
    expect(isDeletedEmail(null)).toBe(false)
    expect(emptiedPromoter('other').email).not.toBe(e.email)
  })
})

describe('deleting a promoter account', () => {
  it('empties the details, removes phones, choices, notes and bank details, keeps the door records, deletes the login', async () => {
    const { db, T } = fakeDb(seed())
    const { login, calls } = closer(true)
    expect(await deletePromoterAccount(db, login, { promoterId: PID, userId: UID })).toEqual({ ok: true, keptBank: false, login: 'removed' })
    const p = T.promoters[0]
    expect(p).toMatchObject({ full_name: DELETED_NAME, instagram: null, tiktok: null, facebook: null, suburb: null, signup_ip: null, promoter_code: null, user_id: null, status: 'suspended', marketing_consent: false, date_of_birth: '1900-01-01' })
    expect(JSON.stringify(p)).not.toMatch(/mia|Tran|0400000001|Newstead|1\.2\.3\.4/i)
    expect(T.promoter_push_devices).toEqual([{ id: 'd2', promoter_id: 'someone-else' }])
    expect(T.promoter_pay_choices).toEqual([])
    expect(T.promoter_pay_details).toEqual([])
    expect(T.admin_notes).toEqual([])
    expect(T.guest_registrations).toHaveLength(1)
    expect(T.audit_logs).toEqual([{ action_type: 'promoter_account_deleted', promoter_id: PID, notes: 'Deleted by the promoter.' }])
    expect(calls).toEqual([`remove ${UID}`])
  })

  it('keeps bank details while approved cash is unpaid, and the payout itself', async () => {
    const payouts = [{ id: 'x1', promoter_id: PID, status: 'approved', pay_as: 'cash', pay_cents: 4200 }]
    const { db, T } = fakeDb(seed({ promoter_payouts: payouts }))
    const r = await deletePromoterAccount(db, closer(true).login, { promoterId: PID, userId: UID })
    expect(r).toEqual({ ok: true, keptBank: true, login: 'removed' })
    expect(T.promoter_pay_details).toHaveLength(1)
    expect(T.promoter_payouts).toHaveLength(1)
    expect(T.audit_logs[0].notes).toMatch(/Bank details kept/)
  })

  it('does not keep bank details for credit, paid cash or rolled-over weeks', async () => {
    const payouts = [
      { id: 'x1', promoter_id: PID, status: 'approved', pay_as: 'credit', pay_cents: 6000 },
      { id: 'x2', promoter_id: PID, status: 'paid', pay_as: 'cash', pay_cents: 4200 },
      { id: 'x3', promoter_id: PID, status: 'rolled', pay_as: 'cash', pay_cents: 0 },
    ]
    const { db, T } = fakeDb(seed({ promoter_payouts: payouts }))
    expect(await loadOutstanding(db, PID)).toEqual({ cashCents: 0, creditCents: 6000 })
    expect((await deletePromoterAccount(db, closer(true).login, { promoterId: PID, userId: UID }))).toMatchObject({ ok: true, keptBank: false })
    expect(T.promoter_pay_details).toEqual([])
    expect(T.promoter_payouts).toHaveLength(3)
  })

  it('empties and bans the login when the database will not let it be deleted', async () => {
    const { db } = fakeDb(seed())
    const { login, calls } = closer(false, true)
    expect(await deletePromoterAccount(db, login, { promoterId: PID, userId: UID })).toEqual({ ok: true, keptBank: false, login: 'emptied' })
    expect(calls).toEqual([`remove ${UID}`, `empty ${UID} deleted-${PID}@deleted.invalid`])
  })

  it('says so, and leaves a note for a person, when the login can be neither deleted nor emptied', async () => {
    const { db, T } = fakeDb(seed())
    expect(await deletePromoterAccount(db, closer(false, false).login, { promoterId: PID, userId: UID })).toEqual({ ok: false, reason: 'login_failed' })
    expect(T.promoters[0].full_name).toBe(DELETED_NAME)
    expect(T.audit_logs.map((a: any) => a.action_type)).toEqual(['promoter_account_deleted', 'promoter_account_deleted_login_left'])
  })

  it('changes nothing at all if the details cannot be emptied', async () => {
    const { db, T, log } = fakeDb(seed(), { failUpdate: true })
    const { login, calls } = closer(true)
    expect(await deletePromoterAccount(db, login, { promoterId: PID, userId: UID })).toEqual({ ok: false, reason: 'details_failed' })
    expect(T.promoters[0].full_name).toBe('Mia Tran')
    expect(log).toEqual([])
    expect(calls).toEqual([])
  })

  it("never deletes somebody else's account, a house link, or the same account twice", async () => {
    const other = fakeDb(seed())
    expect(await deletePromoterAccount(other.db, closer(true).login, { promoterId: PID, userId: 'another-user' })).toEqual({ ok: false, reason: 'not_found' })
    expect(other.T.promoters[0].full_name).toBe('Mia Tran')
    const house = fakeDb(seed({ promoters: [promoter({ is_house: true })] }))
    expect(await deletePromoterAccount(house.db, closer(true).login, { promoterId: PID, userId: UID })).toEqual({ ok: false, reason: 'house' })
    const gone = fakeDb(seed({ promoters: [promoter({ email: `deleted-${PID}@deleted.invalid`, user_id: null })] }))
    expect(await deletePromoterAccount(gone.db, closer(true).login, { promoterId: PID, userId: UID })).toEqual({ ok: false, reason: 'already' })
    expect(await deletePromoterAccount(fakeDb({ promoters: [] }).db, closer(true).login, { promoterId: PID, userId: UID })).toEqual({ ok: false, reason: 'not_found' })
  })

  it('still works before the pay and push tables exist', async () => {
    const { db, T } = fakeDb(seed(), { missing: ['promoter_push_devices', 'promoter_pay_choices', 'promoter_pay_details', 'promoter_payouts'] })
    expect(await deletePromoterAccount(db, closer(true).login, { promoterId: PID, userId: UID })).toMatchObject({ ok: true })
    expect(T.promoters[0].full_name).toBe(DELETED_NAME)
  })
})

describe('bank details kept for a deleted account', () => {
  const DEL = { email: `deleted-${PID}@deleted.invalid` }
  it('go once the cash is paid', async () => {
    const { db, T } = fakeDb({
      promoter_pay_details: [{ promoter_id: PID, promoters: DEL }, { promoter_id: 'live', promoters: { email: 'sam@example.com' } }],
      promoter_payouts: [{ promoter_id: PID, status: 'paid', pay_as: 'cash' }],
    })
    expect(await sweepDeletedBankDetails(db)).toBe(1)
    expect(T.promoter_pay_details).toEqual([{ promoter_id: 'live', promoters: { email: 'sam@example.com' } }])
  })
  it('stay while cash is still approved and unpaid', async () => {
    const { db, T } = fakeDb({
      promoter_pay_details: [{ promoter_id: PID, promoters: DEL }],
      promoter_payouts: [{ promoter_id: PID, status: 'approved', pay_as: 'cash' }],
    })
    expect(await sweepDeletedBankDetails(db)).toBe(0)
    expect(T.promoter_pay_details).toHaveLength(1)
  })
  it("never touches a live promoter's details, and never throws", async () => {
    const { db, T } = fakeDb({ promoter_pay_details: [{ promoter_id: 'live', promoters: { email: 'sam@example.com' } }], promoter_payouts: [] })
    expect(await sweepDeletedBankDetails(db)).toBe(0)
    expect(T.promoter_pay_details).toHaveLength(1)
    expect(await sweepDeletedBankDetails({ from() { throw new Error('down') } } as any)).toBe(0)
  })
})

describe('the switch', () => {
  it('is off until migration 0066 is applied', async () => {
    expect(await deletionReady(fakeDb({}).db)).toBe(false)
    expect(await deletionReady(fakeDb({}, { rpc: true }).db)).toBe(true)
    expect(await deletionReady({ rpc() { throw new Error('down') } } as any)).toBe(false)
  })
})
