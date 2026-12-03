import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { GROUP_PHONE, clubSkin, esc, lunaSkin, shell, tones, venueFrom } from './blocks'
import { boothOfferEmail } from './guests'
import { movedNightEmail } from './moved-night'
import { universityEmails } from './university'
import { readFileSync } from 'node:fs'
import { promoterNudgeEmail, promoterWelcomeEmail, whatsappInviteEmail } from './promoters'
import { WHATSAPP_CHANNEL_BODY, WHATSAPP_CHANNEL_TITLE } from '@/lib/whatsapp-copy'
import { THEMES } from '@/lib/venue-theme'

const SITE = 'https://promoter.lunagroup.com.au'

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = SITE
  process.env.NEXT_PUBLIC_MEMBERSHIPS_URL = 'https://memberships.lunagroup.com.au'
})
afterEach(() => {
  delete process.env.NEXT_PUBLIC_SITE_URL
  delete process.env.NEXT_PUBLIC_MEMBERSHIPS_URL
})

/** Every email: the frame, the preheader, and nothing pointing at a reply. */
function frame(html: string) {
  expect(html.startsWith('<!doctype html>')).toBe(true)
  expect(html).toContain('max-width:600px')
  expect(html).toContain('<!--[if mso]><table role="presentation" width="600"')
  expect(html).toContain('mso-hide:all')
  expect(html).not.toMatch(/just reply/i)
  expect(html).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u)
}

describe('blocks', () => {
  it('escapes guest text and quotes', () => {
    expect(esc(`<b>"Tom's"</b>`)).toBe('&lt;b&gt;&quot;Tom&#39;s&quot;&lt;/b&gt;')
    expect(esc(null)).toBe('')
  })
  it('a club skin is the venue theme, with the email headline 2px up', () => {
    const t = THEMES['pump-nightclub']
    const s = clubSkin(t, SITE, 'Pump Nightclub')
    expect(s.h1).toBe(t.h1 + 2)
    expect(s.hero).toBe(`${SITE}${t.hero}`)
    expect(s.outlookHero).toBe(`${SITE}${t.outlookHero}`)
    expect(s.name).toBe('Pump Nightclub')
  })
  it('the group skin carries its own tones', () => {
    const s = lunaSkin(SITE)
    expect(tones(s)).toMatchObject({ panel: '#15131F', line: '#2A2638', muted: '#A49FB8', btn: '#E7C873' })
  })
  it('escapes the title and preheader', () => {
    const html = shell(lunaSkin(SITE), 'A <b> title', 'pre <i>', [])
    expect(html).toContain('<title>A &lt;b&gt; title</title>')
    expect(html).toContain('pre &lt;i&gt;')
  })
  it('names the venue as the sender', () => {
    expect(venueFrom('Pump Nightclub')).toBe('Pump Nightclub <noreply@lunagroup.com.au>')
    expect(venueFrom('<x>"\n')).toBe('x <noreply@lunagroup.com.au>')
    expect(venueFrom('')).toBe('Luna Group <noreply@lunagroup.com.au>')
  })
})

describe('booth offer', () => {
  const offer = {
    amountCents: 20000, url: 'https://reservations.lunagroup.com.au/o/tok123', expiresAt: '2026-12-10T08:00:00Z',
    boothName: 'Booth 4', capacityMax: 10, payInFull: false,
  }
  const base = { first: 'Sam', venue: 'Eclipse', venueSlug: 'eclipse', occasion: 'Birthday', eventDate: '2026-10-31' }

  it('a custom offer: the price, the one-off link and its expiry, in the venue’s own email', () => {
    const m = boothOfferEmail({ ...base, offer })
    frame(m.html)
    expect(m.subject).toBe("Happy birthday, Sam: here's our present to you")
    expect(m.from).toBe('Eclipse <noreply@lunagroup.com.au>')
    expect(m.html).toContain("Happy birthday, Sam! Here&#39;s our present to you")
    expect(m.html).toContain('You&rsquo;re on the list for Saturday 31 October.')
    expect(m.html).toContain("a VIP booth for your birthday, for you and the group.")
    expect(m.html).toContain('Your VIP booth price: $200')
    expect(m.html).toContain('href="https://reservations.lunagroup.com.au/o/tok123"')
    expect(m.html).toContain('>Book my booth</a>')
    expect(m.html).toContain('This link is just for you and works once. Valid until Thu 10 Dec, 6pm.')
    expect(m.html).toContain('Booth 4')
    expect(m.html).toContain('Seats up to 10.')
    expect(m.html).toContain('A deposit when you book locks it in.')
    expect(m.html).toContain(`${SITE}/brand/email/booth-eclipse.jpg`)
    expect(m.html).toContain(GROUP_PHONE)
    expect(m.html).toContain('guest list for your birthday.')
    // The general booth page is not linked: the one-off link is the only way in.
    expect(m.html).not.toContain('https://reservations.lunagroup.com.au/on/eclipse')
  })
  it('pay in full says so', () => {
    const m = boothOfferEmail({ ...base, offer: { ...offer, payInFull: true } })
    expect(m.html).toContain('You pay the full $200 when you book.')
  })
  it('without an offer: the booth page and no price, and the Luna look without a theme', () => {
    const m = boothOfferEmail({ ...base, venue: 'Silk', venueSlug: 'silk', occasion: null, eventDate: null })
    frame(m.html)
    expect(m.subject).toBe("Here's our present to you, Sam")
    expect(m.from).toBe('Luna Group <noreply@lunagroup.com.au>')
    expect(m.html).not.toContain('$')
    expect(m.html).toContain('Call us on')
    expect(m.html).toContain(`${SITE}/luna-group-white.png`)
  })
  it('escapes the guest name and the booth name', () => {
    const m = boothOfferEmail({ ...base, first: '<script>', offer: { ...offer, boothName: '<b>x</b>' } })
    expect(m.html).not.toContain('<script>')
    expect(m.html).toContain('&lt;script&gt;')
    expect(m.html).toContain('&lt;b&gt;x&lt;/b&gt;')
  })

  /**
   * Queensland liquor promotion rules (Trent, 3 Dec 2026). Every venue, every
   * occasion, with and without an offer: none of these words, no comparison
   * price, nothing struck through.
   */
  const FORBIDDEN: [string, RegExp][] = [
    ['free', /\bfree\b/i], ['complimentary', /complimentary/i], ['on us', /\bon us\b/i], ['discount', /discount/i],
    ['special', /special/i], ['deal', /\bdeals?\b/i], ['bottle', /bottle/i], ['bar access', /bar access/i],
    ['was $', /was \$/i], ['from $', /from \$/i], ['strike', /<s>|<del|<strike|line-through/i],
    // 'present' is allowed: it is the VIP booth at the stated price, never a free gift.
  ]
  const venues = [...Object.keys(THEMES).map((slug) => ({ slug, name: THEMES[slug].short })), { slug: 'silk', name: 'Silk' }]
  for (const v of venues) {
    for (const occasion of ['Birthday', 'Hens party', 'Bucks party', null]) {
      for (const withOffer of [true, false]) {
        it(`${v.slug} · ${occasion ?? 'no occasion'} · ${withOffer ? 'offer' : 'no offer'}: compliant`, () => {
          const m = boothOfferEmail({ first: 'Mia', venue: v.name, venueSlug: v.slug, occasion, eventDate: '2026-12-12', offer: withOffer ? offer : null })
          const all = `${m.subject}\n${m.html}`
          for (const [word, re] of FORBIDDEN) expect(all, `"${word}" in ${v.slug}`).not.toMatch(re)
          if (occasion === 'Birthday') expect(m.subject).toBe("Happy birthday, Mia: here's our present to you")
          else if (occasion === 'Hens party') expect(m.subject).toBe("Here's our present to you, Mia: a VIP booth for the hens")
          else if (occasion === 'Bucks party') expect(m.subject).toBe("Here's our present to you, Mia: a VIP booth for the bucks")
          else expect(m.subject).toBe("Here's our present to you, Mia")
          if (withOffer) {
            expect(m.html).toContain('Your VIP booth price: $200')
            expect((m.html.match(/\$\d/g) ?? []).every((x) => x === '$2')).toBe(true)  // only the offer price
            expect(m.html).toContain(offer.url)
            expect(m.html).toContain('Valid until Thu 10 Dec, 6pm.')
            expect(m.html).toContain('Booth 4')
          }
          expect(m.html).toContain(GROUP_PHONE)
          frame(m.html)
        })
      }
    }
  }
  it('no venue theme still mentions bottles or a booth price', () => {
    for (const t of Object.values(THEMES)) expect(`${t.boothT} ${t.boothP}`).not.toMatch(/bottle|\$|free|complimentary/i)
  })
})

describe('moved night', () => {
  const one = {
    first: 'Jas', venue: 'Su Casa Brisbane', venueSlug: 'su-casa-brisbane', was: 'Monday 2 November',
    nights: ['Thursday 5 November'], nightDates: ['2026-11-05'], qrUrl: `${SITE}/g/tok`, occasion: 'Birthday', plusOnes: 0,
  }
  it('one night: a ticket for the new night and nothing to do', () => {
    const m = movedNightEmail(one)
    frame(m.html)
    expect(m.subject).toBe("Your birthday at Su Casa: we've moved you to Thursday 5 November")
    expect(m.from).toBe('Su Casa Brisbane <noreply@lunagroup.com.au>')
    expect(m.html).toContain('We&rsquo;ve moved you to Thursday')
    expect(m.html).toContain('We&rsquo;re not open on Monday 2 November, so your birthday is now on:')
    expect(m.html).toContain('>THU<')
    expect(m.html).toContain('>05<')
    expect(m.html).toContain('Admit 1')
    expect(m.html).toContain(`${SITE}/g/tok`)
    expect(m.html).toContain('Have a great birthday.')
  })
  it('two nights: both tickets, and the weekend', () => {
    const m = movedNightEmail({ ...one, venue: 'Eclipse', venueSlug: 'eclipse', nights: ['Friday 6 November', 'Saturday 7 November'], nightDates: ['2026-11-06', '2026-11-07'], plusOnes: 2 })
    expect(m.subject).toBe("Your birthday at Eclipse: we've moved you to the weekend")
    expect(m.html).toContain('>FRI<')
    expect(m.html).toContain('>SAT<')
    expect(m.html.match(/Admit 3/g)?.length).toBe(2)
    expect(m.html).toContain('Come whichever suits you.')
  })
  it('no QR link, no button', () => {
    const m = movedNightEmail({ ...one, qrUrl: null })
    expect(m.html).not.toContain('Show my QR code')
  })
})

describe('university membership', () => {
  it('approved: the pass link', () => {
    const m = universityEmails.approved('Sam', 'pass123')
    frame(m.html)
    expect(m.subject).toBe('Your Luna University Membership is approved')
    expect(m.html).toContain('You&rsquo;re a member, Sam')
    expect(m.html).toContain('https://memberships.lunagroup.com.au/m/pass123')
  })
  it('a clearer ID: the upload link in an action card', () => {
    const m = universityEmails.newUpload('Sam', 'pass123')
    frame(m.html)
    expect(m.subject).toBe('Action needed: upload a clearer university ID')
    expect(m.html).toContain('https://memberships.lunagroup.com.au/m/pass123/reupload')
    expect(m.html).toContain('border-top:4px solid #E7C873')
  })
  it('in review, received and rejected', () => {
    expect(universityEmails.review('Sam').subject).toBe('Your Luna University Membership application is under review')
    expect(universityEmails.received('Sam').html).toContain('We&rsquo;ve got your application, Sam')
    const r = universityEmails.rejected('Sam')
    expect(r.subject).toBe('Your Luna University Membership application: an update')
    expect(r.html).toContain('https://memberships.lunagroup.com.au/memberships/university')
  })
  it('never shows a score or a reason code', () => {
    for (const m of [universityEmails.rejected('Sam'), universityEmails.review('Sam')]) {
      expect(m.html).not.toMatch(/score|confidence|fraud/i)
    }
  })
})

describe('promoters', () => {
  it('nudge: the live link and the dashboard', () => {
    const m = promoterNudgeEmail('Jess Morgan', 'JESSM')
    frame(m.html)
    expect(m.subject).toBe('Your Luna Group guest list link is still live')
    expect(m.html).toContain('We miss you on the list, Jess')
    expect(m.html).toContain(`${SITE}/p/JESSM`)
    expect(m.html).toContain(`${SITE}/promoter`)
  })
  it('channel invite: privacy is only promised for a channel', () => {
    const channel = whatsappInviteEmail('Jess Morgan', 'https://whatsapp.com/channel/abc', 'catch_up')
    frame(channel.html)
    expect(channel.subject).toBe('Follow the Luna promoter WhatsApp channel')
    expect(channel.html).toContain('Follow the promoter channel, Jess')
    expect(channel.html).toContain('Your number stays private')
    const group = whatsappInviteEmail('Jess Morgan', 'https://chat.whatsapp.com/xyz', 'welcome')
    expect(group.html).toContain('You&rsquo;re in, Jess')
    expect(group.html).not.toContain('Your number stays private')
  })
  it('welcome: a channel card when a link is set, and nothing when it is empty', () => {
    const invite = 'https://whatsapp.com/channel/abc'
    const m = promoterWelcomeEmail('Jess Morgan', 'JESSM', invite)
    frame(m.html)
    expect(m.subject).toBe("You're in: your Luna guest list link")
    expect(m.html).toContain('You&rsquo;re in, Jess')
    expect(m.html).toContain(WHATSAPP_CHANNEL_TITLE)
    expect(m.html).toContain('headliner drops and promoter perks')
    expect(m.html).toContain(`href="${invite}"`)
    expect(m.html).toContain('>Follow<')
    expect(m.html).toContain(`${SITE}/p/JESSM`)
    expect(m.html).toContain(`${SITE}/promoter`)
    const blank = promoterWelcomeEmail('Jess Morgan', 'JESSM', '   ')
    expect(blank.html).not.toContain(WHATSAPP_CHANNEL_TITLE)
    expect(blank.html).not.toContain('whatsapp.com')
    expect(blank.html).toContain(`${SITE}/promoter`)
    const named = promoterWelcomeEmail('<script>', 'JESSM', null)
    expect(named.html).not.toContain('<script>')
  })
  it('the edge-function welcome repeats the same channel copy', () => {
    const edge = readFileSync(new URL('../../../supabase/functions/promoter-emails/index.ts', import.meta.url), 'utf8')
    expect(edge).toContain(WHATSAPP_CHANNEL_TITLE)
    expect(edge).toContain('headliner drops and promoter perks')
    expect(edge).toContain(WHATSAPP_CHANNEL_BODY.replace(/\u2019/g, '&rsquo;'))
    expect(edge).toContain('if (invite) rows.push(channelCard(invite))')
  })
})
