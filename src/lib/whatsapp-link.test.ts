import { describe, expect, it } from 'vitest'
import { followBarHref, isWhatsappInvite } from './whatsapp-link'

const CH = 'https://whatsapp.com/channel/0029Vb8jjY7DOQITqywsl63h'

describe('followBarHref', () => {
  it('tags the channel link for each placement', () => {
    expect(followBarHref(CH, 'guestlist_email')).toBe(`${CH}?utm_source=guestlist_email&utm_medium=whatsapp_bar`)
    expect(followBarHref(CH, 'guest_pass')).toBe(`${CH}?utm_source=guest_pass&utm_medium=whatsapp_bar`)
  })
  it('keeps existing params and trims', () => {
    const href = followBarHref(`  ${CH}?lang=en&ref=a%20b  `, 'guest_pass')!
    const u = new URL(href)
    expect(u.searchParams.get('lang')).toBe('en')
    expect(u.searchParams.get('ref')).toBe('a b')
    expect(u.searchParams.get('utm_source')).toBe('guest_pass')
    expect(u.searchParams.get('utm_medium')).toBe('whatsapp_bar')
    expect(href).not.toContain('%25')
  })
  it('replaces rather than duplicates a utm_source already on the link', () => {
    const href = followBarHref(`${CH}?utm_source=old`, 'guestlist_email')!
    expect(new URL(href).searchParams.getAll('utm_source')).toEqual(['guestlist_email'])
  })
  it('accepts a group invite link too', () => {
    expect(followBarHref('https://chat.whatsapp.com/AbC123', 'guest_pass')).toBe('https://chat.whatsapp.com/AbC123?utm_source=guest_pass&utm_medium=whatsapp_bar')
  })
  it('is null without a real WhatsApp link', () => {
    for (const bad of [null, undefined, '', '   ', 'not a url', 'https://example.com/channel/x', 'http://whatsapp.com/channel/x', 'https://whatsapp.com/', 'https://chat.whatsapp.com/']) {
      expect(followBarHref(bad, 'guestlist_email'), String(bad)).toBeNull()
      expect(isWhatsappInvite(bad), String(bad)).toBe(false)
    }
  })
})
