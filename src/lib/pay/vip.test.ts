import { describe, expect, it } from 'vitest'
import { readVipAnswer, vipConfig, vipCreditKey, vipSignature } from './vip'

const KEY = 'test-only-not-a-real-key-0123456789abcdef'

describe('the Luna VIP link', () => {
  it('signs a credit exactly as the VIP app checks it', () => {
    // Pinned in both repos: backend/tests/test_promoter_pay.py in the Luna repo holds the same three values.
    const body = JSON.stringify({
      key: vipCreditKey('11111111-2222-3333-4444-555555555555', '2026-12-07'),
      email: 'sam@example.com', points: 3000, credit_cents: 3000, week: '2026-12-07',
    })
    expect(body).toBe('{"key":"promoter-pay:11111111-2222-3333-4444-555555555555:2026-12-07","email":"sam@example.com","points":3000,"credit_cents":3000,"week":"2026-12-07"}')
    expect(vipSignature(KEY, '1796896800', body)).toBe('a9e10c3c296ac664949af051fd0c7700dac14e52df1a24548fabee55e97eb886')
  })
  it('is off without an https address and a long key', () => {
    expect(vipConfig({} as NodeJS.ProcessEnv)).toBeNull()
    expect(vipConfig({ LUNA_VIP_API_URL: 'https://vip.example', PROMOTER_PAY_VIP_KEY: 'short' } as unknown as NodeJS.ProcessEnv)).toBeNull()
    expect(vipConfig({ LUNA_VIP_API_URL: 'http://vip.example', PROMOTER_PAY_VIP_KEY: KEY } as unknown as NodeJS.ProcessEnv)).toBeNull()
    expect(vipConfig({ LUNA_VIP_API_URL: 'https://vip.example/', PROMOTER_PAY_VIP_KEY: KEY } as unknown as NodeJS.ProcessEnv)).toEqual({ base: 'https://vip.example', key: KEY })
  })
  it('only calls points sent when the VIP app says so', () => {
    expect(readVipAnswer(null)).toEqual({ status: 'off' })
    expect(readVipAnswer({ status: 200, json: { status: 'credited', points: 3000, ref: 'pts_1' } }, 3000)).toEqual({ status: 'sent', ref: 'pts_1', points: 3000 })
    expect(readVipAnswer({ status: 200, json: { status: 'duplicate', points: 3000, ref: 'pts_1' } }, 3000).status).toBe('sent')
    expect(readVipAnswer({ status: 404, json: { status: 'no_member' } }, 3000).status).toBe('no_member')
    expect(readVipAnswer({ status: 409, json: { status: 'not_verified' } }, 3000).status).toBe('not_verified')
  })
  it('anything else is a failure, never a quiet success', () => {
    expect(readVipAnswer({ status: 0, json: null }, 3000).status).toBe('failed')
    expect(readVipAnswer({ status: 200, json: null }, 3000).status).toBe('failed')
    expect(readVipAnswer({ status: 200, json: { status: 'ok' } }, 3000).status).toBe('failed')
    expect(readVipAnswer({ status: 401, json: { detail: 'Not signed.' } }, 3000).status).toBe('failed')
    expect(readVipAnswer({ status: 500, json: { status: 'credited', points: 3000 } }, 3000).status).toBe('failed')
    // Already paid for this week at another amount.
    expect(readVipAnswer({ status: 200, json: { status: 'duplicate', points: 2500 } }, 3000).status).toBe('failed')
  })
})
