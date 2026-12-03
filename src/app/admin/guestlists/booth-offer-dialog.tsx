'use client'
/**
 * The Booth offer pop-up on the Guest lists screen (Trent, 3 Dec 2026).
 *
 * The manager types the VIP booth price, picks a booth from Reservations,
 * the link's lifetime and how to send it, sees the email and the exact text,
 * confirms, and sends. Replaces the old one-click send.
 *
 * Everything the pop-up shows about permission and consent is a convenience:
 * the server actions check the session, the venue, the occasion, opt-out and the price
 * again on every call.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { listBoothOfferBooths, previewBoothOffer, sendBoothOffer } from '../actions'
import {
  OFFER_DEFAULT_EXPIRY, channelsLabel, dollarsToCents, firstName, formatDollars, priceProblem,
  type ChannelResult, type OfferChannel, type OfferExpiry,
} from '@/lib/booth-offer'
import { BoothOfferDialogView, type ChannelBox, type DialogBooth, type DialogPreview } from './booth-offer-dialog-view'

export { BoothOfferDialogView } from './booth-offer-dialog-view'

export interface BoothOfferDialogProps {
  registrationId: string
  guest: { name: string; first: string; email: string | null; mobile: string | null; partySize: number | null; night: string | null; venue: string }
  resend: boolean
  onClose: () => void
  onSent: (amountCents: number) => void
}

const OFF: ChannelBox = { checked: false, disabled: true, reason: null }

export function BoothOfferDialog({ registrationId, guest, resend, onClose, onSent }: BoothOfferDialogProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [booths, setBooths] = useState<DialogBooth[]>([])
  const [price, setPrice] = useState('')
  const [boothId, setBoothId] = useState('')
  const [expires, setExpires] = useState<OfferExpiry>(OFFER_DEFAULT_EXPIRY)
  const [payInFull, setPayInFull] = useState(false)
  const [email, setEmail] = useState<ChannelBox>(OFF)
  const [sms, setSms] = useState<ChannelBox>(OFF)
  const [partySize, setPartySize] = useState<number | null>(guest.partySize)
  const [preview, setPreview] = useState<DialogPreview | null>(null)
  const [step, setStep] = useState<'form' | 'confirm' | 'done'>('form')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [results, setResults] = useState<ChannelResult[] | null>(null)
  const sendingRef = useRef(false)
  const dialogRef = useRef<HTMLDivElement>(null)

  const booth = booths.find((b) => b.id === boothId) ?? null
  const listedCents = booth?.listedCents ?? null
  const priceError = price ? priceProblem(price, listedCents) : null
  const cents = priceError ? null : dollarsToCents(price)
  const channels: OfferChannel[] = [...(email.checked ? ['email' as const] : []), ...(sms.checked ? ['sms' as const] : [])]
  const canContinue = !!cents && !!boothId && channels.length > 0 && !loading && !loadError

  // ── load the booths and what the server knows about the guest ──
  useEffect(() => {
    let live = true
    listBoothOfferBooths(registrationId)
      .then((res) => {
        if (!live) return
        if (!res.ok) { setLoadError(res.error); return }
        setBooths(res.booths)
        const g = res.guest
        setPartySize(g.partySize)
        setEmail(g.hasEmail ? { checked: true, disabled: false, reason: null } : { checked: false, disabled: true, reason: 'No email on file.' })
        if (!g.sms.allowed) setSms({ checked: false, disabled: true, reason: g.sms.reason })
        else if (!g.smsReady.ok) setSms({ checked: false, disabled: true, reason: g.smsReady.reason })
        else setSms({ checked: true, disabled: false, reason: null })
      })
      .catch(() => { if (live) setLoadError('Could not load booths. You may not have access to this venue.') })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [registrationId])

  // ── live preview, debounced; mints nothing ──
  useEffect(() => {
    if (!cents || !boothId || step === 'done') { setPreview(null); return }
    let live = true
    setPreview((p) => ({ ...(p ?? { subject: null, summary: [], smsText: null, smsChars: null, smsSegments: null }), loading: true, error: null }))
    const t = setTimeout(() => {
      previewBoothOffer(registrationId, { amountCents: cents, boothId, payInFull, expiresInHours: expires, channels: channels.length ? channels : ['email'] })
        .then((res) => {
          if (!live) return
          if (!res.ok) { setPreview({ loading: false, error: res.error, subject: null, summary: [], smsText: null, smsChars: null, smsSegments: null }); return }
          setPreview({
            loading: false, error: null,
            subject: email.checked ? res.email.subject : null, summary: email.checked ? res.email.summary : [],
            smsText: sms.checked ? res.sms.text : null, smsChars: res.sms.chars, smsSegments: res.sms.segments,
          })
        })
        .catch(() => { if (live) setPreview({ loading: false, error: 'Preview unavailable.', subject: null, summary: [], smsText: null, smsChars: null, smsSegments: null }) })
    }, 400)
    return () => { live = false; clearTimeout(t) }
    // channels is derived from email/sms, which are listed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registrationId, cents, boothId, payInFull, expires, email.checked, sms.checked, step === 'done'])

  // ── focus: into the dialog on open, back to the opener on close ──
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => { opener?.focus?.() }
  }, [])

  const close = useCallback(() => { if (!sendingRef.current) onClose() }, [onClose])

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') { e.stopPropagation(); close(); return }
    if (e.key !== 'Tab' || !dialogRef.current) return
    const f = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[href],[tabindex]:not([tabindex="-1"])',
    ))
    if (f.length === 0) return
    const first = f[0], last = f[f.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  async function send() {
    if (sendingRef.current || !cents) return
    sendingRef.current = true
    setSending(true); setSendError(null); setResults(null)
    try {
      const res = await sendBoothOffer(registrationId, { amountCents: cents, boothId, payInFull, expiresInHours: expires, channels })
      setResults(res.results ?? null)
      if (res.ok) { setStep('done'); onSent(res.amountCents ?? cents) }
      else setSendError(res.error ?? 'The offer was not sent.')
    } catch {
      setSendError('The offer was not sent. You may not have access to this venue.')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  return (
    <BoothOfferDialogView
      guest={{ name: guest.name, night: guest.night, venue: guest.venue, partySize, email: guest.email, mobile: guest.mobile }}
      resend={resend}
      loading={loading}
      loadError={loadError}
      booths={booths}
      price={price}
      priceError={priceError}
      listedCents={listedCents}
      boothId={boothId}
      expiresInHours={expires}
      payInFull={payInFull}
      email={email}
      sms={sms}
      preview={preview}
      step={step}
      confirmLine={cents ? `Send ${formatDollars(cents)} offer to ${firstName(guest.first)} by ${channelsLabel(channels)}?` : ''}
      sending={sending}
      sendError={sendError}
      results={results}
      canContinue={canContinue}
      dialogRef={dialogRef}
      onKeyDown={onKeyDown}
      on={{
        price: setPrice,
        booth: setBoothId,
        expires: setExpires,
        payInFull: setPayInFull,
        email: (v) => setEmail((b) => ({ ...b, checked: v })),
        sms: (v) => setSms((b) => ({ ...b, checked: v })),
        next: () => { if (canContinue) { setSendError(null); setResults(null); setStep('confirm') } },
        back: () => setStep('form'),
        send,
        close,
      }}
    />
  )
}
