import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ generateLink: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createServiceClient: () => ({ auth: { admin: { generateLink: h.generateLink } } }) }))
import { POST } from '@/app/api/auth/reset/route'

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8')
let n = 0
const ask = (body: unknown, ip = `10.0.0.${++n}`) => POST(new Request('https://evil.example/api/auth/reset', {
  method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify(body),
}))

describe('asking for a reset link', () => {
  const mail = vi.fn()
  beforeEach(() => {
    vi.stubEnv('RESEND_API_KEY', 're_test')
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://promoter.lunagroup.com.au')
    vi.stubGlobal('fetch', mail)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mail.mockReset().mockResolvedValue(new Response('{}'))
    h.generateLink.mockReset().mockResolvedValue({ data: { properties: { hashed_token: 'tok/1' } }, error: null })
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('emails a link to our own reset page, to the address asked for', async () => {
    const r = await ask({ email: ' Jess@Example.com ' })
    expect(r.status).toBe(200)
    expect(h.generateLink).toHaveBeenCalledWith({ type: 'recovery', email: 'jess@example.com' })
    const sent = JSON.parse(mail.mock.calls[0][1].body)
    expect(sent.to).toEqual(['jess@example.com'])
    expect(sent.html).toContain('https://promoter.lunagroup.com.au/auth/reset?t=tok%2F1')
    expect(sent.html).not.toContain('evil.example')
  })
  it('says the same for an address with no login, and sends nothing', async () => {
    const known = await (await ask({ email: 'a@example.com' })).json()
    mail.mockClear()
    h.generateLink.mockResolvedValue({ data: null, error: { status: 404, code: 'user_not_found' } })
    const r = await ask({ email: 'nobody@example.com' })
    expect([r.status, await r.json()]).toEqual([200, known])
    expect(mail).not.toHaveBeenCalled()
  })
  it('never hands the token back to the browser', async () => {
    expect(await (await ask({ email: 'b@example.com' })).text()).not.toContain('tok')
  })
  it('owns up when the email did not send', async () => {
    mail.mockResolvedValue(new Response('no', { status: 500 }))
    expect((await ask({ email: 'c@example.com' })).status).toBe(500)
  })
  it('stops one inbox being flooded', async () => {
    const s = []
    for (let i = 0; i < 5; i++) s.push((await ask({ email: 'd@example.com' })).status)
    expect(s).toContain(429)
  })
  it('turns away junk', async () => {
    expect((await ask({ email: 'nope' })).status).toBe(400)
  })
})

describe('the reset page', () => {
  const page = read('src/app/auth/reset/page.tsx')
  it('proves the link before changing a password, on submit and not on load', () => {
    expect(page.indexOf('verifyOtp(')).toBeGreaterThan(page.indexOf('async function submit'))
    expect(page.indexOf('updateUser(')).toBeGreaterThan(page.indexOf('verifyOtp('))
  })
  it('never treats whoever is signed in as the account being reset', () => {
    expect(page).not.toMatch(/hasSession/)
    expect(page).toMatch(/now\.user\?\.id !== provedFor\.current/)
  })
})
