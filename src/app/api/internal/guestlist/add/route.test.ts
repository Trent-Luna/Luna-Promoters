import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: () => ({ rpc: h.rpc }) }))

import { POST } from './route'

const body = {
  venue_id: '39b4c0ae-bf0c-4774-b16e-8151192267af', event_date: '2026-12-11',
  first_name: 'Sam', last_name: 'Lee', mobile: '0400000000', email: 'sam@example.com',
}
function call() {
  return POST(new Request('http://x/api/internal/guestlist/add', {
    method: 'POST', headers: { 'x-api-key': 'k' }, body: JSON.stringify(body),
  }))
}

describe('CRM guest list add: error mapping', () => {
  beforeEach(() => { process.env.INTERNAL_API_KEY = 'k'; h.rpc.mockReset() })

  it('no guest list that weekday → 422 with the message and the next night', async () => {
    h.rpc.mockResolvedValue({ data: {
      ok: false, error: 'guestlist_closed', reason: 'closed_weekday',
      message: "There's no guest list at Eclipse AfterDark on Fridays.", suggested: '2026-12-12',
    }, error: null })
    const res = await call()
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({
      ok: false, error: 'guestlist_closed', reason: 'closed_weekday',
      detail: "There's no guest list at Eclipse AfterDark on Fridays.",
      message: "There's no guest list at Eclipse AfterDark on Fridays.",
      suggested: '2026-12-12',
    })
  })

  it('existing errors keep their status and shape', async () => {
    h.rpc.mockResolvedValue({ data: { ok: false, error: 'duplicate' }, error: null })
    let res = await call()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ ok: false, error: 'duplicate' })

    h.rpc.mockResolvedValue({ data: { ok: false, error: 'guestlist_closed', closes_at: 'x' }, error: null })
    res = await call()
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ ok: false, error: 'guestlist_closed' })

    h.rpc.mockResolvedValue({ data: { ok: false, error: 'not_trading', suggested: '2026-12-12' }, error: null })
    res = await call()
    expect(res.status).toBe(422)
    expect(await res.json()).toEqual({ ok: false, error: 'not_trading' })
  })
})
