import { describe, expect, it } from 'vitest'
import { applySmsOptOut, isStopKeyword, twilioSignatureValid, twilioWebhookUrl } from './sms-optout'
import { createHmac } from 'node:crypto'

describe('isStopKeyword', () => {
  it.each(['STOP', 'stop', ' Stop ', 'stopall', 'UNSUBSCRIBE', 'cancel', 'END', 'quit', 'stop!', 'STOP.'])(
    'treats %j as a stop',
    (w) => expect(isStopKeyword(w)).toBe(true),
  )
  it.each(['hello', 'STOP please', 'start', '', null, undefined])(
    'leaves %j alone',
    (w) => expect(isStopKeyword(w as any)).toBe(false),
  )
})

describe('twilioSignatureValid', () => {
  const url = 'https://guestlist.lunagroup.com.au/api/webhooks/twilio/sms'
  const params = { Body: 'STOP', From: '+61412345678' }
  const token = 'test-token'
  const signature = createHmac('sha1', token)
    .update(url + 'BodySTOPFrom+61412345678', 'utf8')
    .digest('base64')

  it('accepts a real signature', () => {
    expect(twilioSignatureValid({ url, params, signature, authToken: token })).toBe(true)
  })
  it('rejects a wrong token, a missing signature, or a padded one', () => {
    expect(twilioSignatureValid({ url, params, signature, authToken: 'nope' })).toBe(false)
    expect(twilioSignatureValid({ url, params, signature: null, authToken: token })).toBe(false)
    expect(twilioSignatureValid({ url, params, signature: signature + 'x', authToken: token })).toBe(false)
  })
})

describe('twilioWebhookUrl', () => {
  it('prefers the configured URL, then the site URL', () => {
    expect(twilioWebhookUrl('http://localhost/api/webhooks/twilio/sms', { TWILIO_SMS_WEBHOOK_URL: 'https://x.example/hook/' })).toBe('https://x.example/hook')
    expect(twilioWebhookUrl('http://localhost/api/webhooks/twilio/sms', { NEXT_PUBLIC_SITE_URL: 'https://guestlist.lunagroup.com.au' })).toBe('https://guestlist.lunagroup.com.au/api/webhooks/twilio/sms')
  })
})

describe('applySmsOptOut', () => {
  it('calls guest_sms_optout with the E.164 number', async () => {
    const calls: any[] = []
    const svc = { rpc: async (fn: string, args: any) => { calls.push({ fn, args }); return { data: 2, error: null } } }
    expect(await applySmsOptOut(svc, '0412 345 678')).toEqual({ ok: true, updated: 2 })
    expect(calls).toEqual([{ fn: 'guest_sms_optout', args: { p_mobile: '+61412345678' } }])
  })
  it('refuses a number we cannot dial, and surfaces an RPC error', async () => {
    expect(await applySmsOptOut({ rpc: async () => ({ data: 0, error: null }) }, 'nope')).toEqual({ ok: false, error: 'Not a number we can match.' })
    const res = await applySmsOptOut({ rpc: async () => ({ data: null, error: { message: 'fn missing' } }) }, '+61412345678')
    expect(res).toEqual({ ok: false, error: 'fn missing' })
  })
})
