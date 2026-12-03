import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BoothOfferDialogView, NOOP_HANDLERS, boothLabel, type BoothOfferDialogViewProps } from './booth-offer-dialog-view'

const BOOTH = '3f1c2b9a-1d2e-4f50-8a6b-0c9d8e7f6a5b'

function props(over: Partial<BoothOfferDialogViewProps> = {}): BoothOfferDialogViewProps {
  return {
    guest: { name: 'Mia Lee', night: '2026-12-12', venue: 'Pump Nightclub', partySize: 6, email: 'mia@example.com', mobile: '0412 345 678' },
    resend: false, loading: false, loadError: null,
    booths: [{ id: BOOTH, name: 'Booth 4', area: 'Main floor', capacityMax: 10, listedCents: 35000 }],
    price: '200', priceError: null, listedCents: 35000, boothId: BOOTH, expiresInHours: 72, payInFull: false,
    email: { checked: true, disabled: false, reason: null },
    sms: { checked: false, disabled: true, reason: 'Guest did not agree to marketing at sign-up.' },
    preview: {
      loading: false, error: null, subject: "Happy birthday, Mia: here's our present to you",
      summary: ["Happy birthday, Mia! Here's our present to you", 'Your VIP booth price: $200'],
      smsText: "Luna Group: Happy birthday, Mia! Here's our present to you. $200, Pump. https://x Reply STOP to opt out.",
      smsChars: 104, smsSegments: 1,
    },
    step: 'form', confirmLine: 'Send $200 offer to Mia by email?', sending: false, sendError: null, results: null,
    canContinue: true, on: NOOP_HANDLERS,
    ...over,
  }
}
const render = (p: BoothOfferDialogViewProps) => renderToStaticMarkup(createElement(BoothOfferDialogView, p))

describe('BoothOfferDialogView', () => {
  it('the form: guest summary, labelled inputs, the listed price hint, channels with reasons, the preview', () => {
    const html = render(props())
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('aria-labelledby="booth-offer-title"')
    expect(html).toContain('Mia Lee')
    expect(html).toContain('Saturday 12 December')
    expect(html).toContain('Pump Nightclub')
    expect(html).toContain('party of 6')
    expect(html).toContain('<label class="label" for="bo-price">VIP booth price ($)</label>')
    expect(html).toContain('for="bo-booth"')
    expect(html).toContain('for="bo-exp"')
    expect(html).toContain('Listed: $350')
    expect(html).toContain('Booth 4 · Main floor · 10 seats')
    expect(html).toContain('24 hours')
    expect(html).toContain('Guest pays the full price now')
    expect(html).toContain('Email · mia@example.com')
    expect(html).toMatch(/id="bo-sms"[^>]*disabled/)
    expect(html).toContain('Guest did not agree to marketing at sign-up.')
    expect(html).toMatch(/Happy birthday, Mia: here(&#x27;|&apos;|&#39;|')s our present to you/)
    expect(html).toContain('104 characters · 1 segment')
    expect(html).toContain('>Review</button>')
  })
  it('a bad price shows its message and Review is disabled', () => {
    const html = render(props({ price: '140', priceError: 'At least $150.', canContinue: false }))
    expect(html).toContain('At least $150.')
    expect(html).toContain('aria-invalid="true"')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Review<\/button>/)
  })
  it('the confirm step, and the send button locks while sending', () => {
    expect(render(props({ step: 'confirm' }))).toContain('Send $200 offer to Mia by email?')
    const busy = render(props({ step: 'confirm', sending: true }))
    expect(busy).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>Sending…<\/button>/)
  })
  it('per-channel results, honest about a failure', () => {
    const html = render(props({ step: 'done', results: [
      { channel: 'email', sent: true, message: 'Email sent to mia@example.com.' },
      { channel: 'sms', sent: false, message: 'Text not sent: SMS not configured.' },
    ] }))
    expect(html).toContain('Offer sent')
    expect(html).toContain('✓ Email sent to mia@example.com.')
    expect(html).toContain('✕ Text not sent: SMS not configured.')
  })
  it('loading, load errors and the re-send warning', () => {
    expect(render(props({ loading: true }))).toContain('Loading booths…')
    expect(render(props({ loadError: "Booth offers aren't available for this venue." }))).toContain('role="alert"')
    expect(render(props({ resend: true }))).toContain('cancels the link this guest already has')
  })
  it('never shows the guest any price but the one typed', () => {
    expect(boothLabel({ id: 'x', name: 'Booth 1', area: null, capacityMax: null, listedCents: 35000 })).toBe('Booth 1')
  })
})
