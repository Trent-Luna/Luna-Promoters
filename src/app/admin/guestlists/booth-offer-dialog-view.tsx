/**
 * The booth-offer pop-up, drawn from plain props only: no server actions, no
 * hooks beyond what React needs, so it renders with react-dom/server for
 * tests and screenshots. BoothOfferDialog (booth-offer-dialog.tsx) owns the
 * state and the calls.
 */
import type { KeyboardEvent, Ref } from 'react'
import type { ChannelResult, OfferExpiry } from '@/lib/booth-offer'
import { OFFER_EXPIRY_HOURS, formatDollars } from '@/lib/booth-offer'

export interface DialogBooth {
  id: string
  name: string
  area: string | null
  capacityMax: number | null
  listedCents: number | null
}

export interface ChannelBox {
  checked: boolean
  disabled: boolean
  /** Why it is disabled, shown under the box. */
  reason: string | null
}

export interface DialogPreview {
  loading: boolean
  error: string | null
  subject: string | null
  summary: string[]
  smsText: string | null
  smsChars: number | null
  smsSegments: number | null
}

export interface BoothOfferDialogViewProps {
  guest: { name: string; night: string | null; venue: string; partySize: number | null; email: string | null; mobile: string | null }
  resend: boolean
  loading: boolean
  loadError: string | null
  booths: DialogBooth[]
  price: string
  priceError: string | null
  listedCents: number | null
  boothId: string
  expiresInHours: OfferExpiry
  payInFull: boolean
  email: ChannelBox
  sms: ChannelBox
  preview: DialogPreview | null
  step: 'form' | 'confirm' | 'done'
  confirmLine: string
  sending: boolean
  sendError: string | null
  results: ChannelResult[] | null
  canContinue: boolean
  dialogRef?: Ref<HTMLDivElement>
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void
  on: {
    price: (v: string) => void
    booth: (v: string) => void
    expires: (v: OfferExpiry) => void
    payInFull: (v: boolean) => void
    email: (v: boolean) => void
    sms: (v: boolean) => void
    next: () => void
    back: () => void
    send: () => void
    close: () => void
  }
}

const noop = () => {}

function nightText(iso: string | null): string {
  if (!iso) return 'No night set'
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
}

export function boothLabel(b: DialogBooth): string {
  return [b.name, b.area, b.capacityMax ? `${b.capacityMax} seats` : null].filter(Boolean).join(' · ')
}

export function BoothOfferDialogView(p: BoothOfferDialogViewProps) {
  const busy = p.sending
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={busy ? undefined : p.on.close}>
      <div
        ref={p.dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="booth-offer-title"
        aria-describedby="booth-offer-guest"
        tabIndex={-1}
        onKeyDown={p.onKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="card w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 space-y-4 text-left outline-none"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0">
            <h2 id="booth-offer-title" className="font-bold text-lg leading-tight">
              {p.resend ? 'Send a new booth offer' : 'VIP booth offer'}
            </h2>
            <p id="booth-offer-guest" className="text-xs text-luna-muted mt-1">
              <span className="font-semibold text-luna-text">{p.guest.name}</span>
              {' · '}{nightText(p.guest.night)}{' · '}{p.guest.venue}
              {p.guest.partySize ? ` · party of ${p.guest.partySize}` : ''}
            </p>
          </div>
          <button type="button" className="btn-ghost !py-1.5 !px-2.5 text-xs ml-auto shrink-0" onClick={p.on.close} disabled={busy} aria-label="Close">
            Close
          </button>
        </div>

        {p.resend && p.step !== 'done' && (
          <p className="rounded-xl bg-amber-500/15 px-3 py-2 text-xs text-amber-200">
            Sending a new offer cancels the link this guest already has.
          </p>
        )}

        {p.loading && <p className="text-sm text-luna-muted" role="status">Loading booths…</p>}
        {p.loadError && <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300" role="alert">{p.loadError}</p>}

        {!p.loading && !p.loadError && p.step === 'form' && (
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="bo-price">VIP booth price ($)</label>
              <input
                id="bo-price" className="input !py-2.5" inputMode="numeric" autoComplete="off" placeholder="e.g. 200"
                value={p.price} onChange={(e) => p.on.price(e.target.value)}
                aria-invalid={!!p.priceError} aria-describedby="bo-price-help"
              />
              <p id="bo-price-help" className={`text-[11px] mt-1 ${p.priceError ? 'text-red-400' : 'text-luna-muted'}`}>
                {p.priceError ?? (p.listedCents ? `Listed: ${formatDollars(p.listedCents)}. The guest only sees your price.` : 'Whole dollars, $150 or more.')}
              </p>
            </div>

            <div>
              <label className="label" htmlFor="bo-booth">Booth</label>
              <select id="bo-booth" className="input !py-2.5" value={p.boothId} onChange={(e) => p.on.booth(e.target.value)}>
                <option value="">{p.booths.length ? 'Choose a booth' : 'No booths free this night'}</option>
                {p.booths.map((b) => <option key={b.id} value={b.id}>{boothLabel(b)}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <label className="label" htmlFor="bo-exp">Link expires</label>
                <select id="bo-exp" className="input !py-2.5" value={p.expiresInHours} onChange={(e) => p.on.expires(Number(e.target.value) as OfferExpiry)}>
                  {OFFER_EXPIRY_HOURS.map((h) => <option key={h} value={h}>{h} hours</option>)}
                </select>
              </div>
              <label className="flex items-start gap-2 text-[13px] cursor-pointer pb-2">
                <input type="checkbox" className="mt-0.5 accent-luna-gold w-4 h-4" checked={p.payInFull} onChange={(e) => p.on.payInFull(e.target.checked)} />
                <span>Guest pays the full price now</span>
              </label>
            </div>

            <fieldset className="space-y-1.5">
              <legend className="label">Send by</legend>
              <ChannelCheckbox id="bo-email" label={p.guest.email ? `Email · ${p.guest.email}` : 'Email'} box={p.email} onChange={p.on.email} />
              <ChannelCheckbox id="bo-sms" label={p.guest.mobile ? `Text · ${p.guest.mobile}` : 'Text'} box={p.sms} onChange={p.on.sms} />
            </fieldset>

            <PreviewPanel preview={p.preview} />

            <div className="flex gap-2 pt-1">
              <button type="button" className="btn-ghost flex-1 !py-2" onClick={p.on.close}>Cancel</button>
              <button type="button" className="btn-gold flex-1 !py-2" onClick={p.on.next} disabled={!p.canContinue}>Review</button>
            </div>
          </div>
        )}

        {!p.loading && !p.loadError && p.step === 'confirm' && (
          <div className="space-y-3">
            <p className="text-base font-semibold">{p.confirmLine}</p>
            <PreviewPanel preview={p.preview} />
            {p.sendError && <p className="rounded-xl bg-red-500/15 px-3 py-2 text-sm text-red-300" role="alert">{p.sendError}</p>}
            {p.results && <Results results={p.results} />}
            <div className="flex gap-2 pt-1">
              <button type="button" className="btn-ghost flex-1 !py-2" onClick={p.on.back} disabled={busy}>Back</button>
              <button type="button" className="btn-gold flex-1 !py-2" onClick={p.on.send} disabled={busy} aria-busy={busy}>
                {busy ? 'Sending…' : 'Send offer'}
              </button>
            </div>
          </div>
        )}

        {p.step === 'done' && (
          <div className="space-y-3" role="status">
            <p className="text-base font-semibold text-emerald-300">Offer sent</p>
            {p.results && <Results results={p.results} />}
            <button type="button" className="btn-gold w-full !py-2" onClick={p.on.close}>Done</button>
          </div>
        )}
      </div>
    </div>
  )
}

function ChannelCheckbox({ id, label, box, onChange }: { id: string; label: string; box: ChannelBox; onChange: (v: boolean) => void }) {
  return (
    <div>
      <label htmlFor={id} className={`flex items-start gap-2 text-[13px] ${box.disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}>
        <input id={id} type="checkbox" className="mt-0.5 accent-luna-gold w-4 h-4" checked={box.checked} disabled={box.disabled}
          onChange={(e) => onChange(e.target.checked)} aria-describedby={box.reason ? `${id}-why` : undefined} />
        <span className="min-w-0 break-all">{label}</span>
      </label>
      {box.reason && <p id={`${id}-why`} className="text-[11px] text-luna-muted ml-6">{box.reason}</p>}
    </div>
  )
}

function PreviewPanel({ preview }: { preview: DialogPreview | null }) {
  if (!preview) return null
  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 space-y-2 text-xs" aria-live="polite">
      <div className="label !mb-0">Preview</div>
      {preview.loading && <p className="text-luna-muted">Updating preview…</p>}
      {preview.error && <p className="text-red-300">{preview.error}</p>}
      {preview.subject && (
        <div>
          <div className="text-luna-muted">Email subject</div>
          <div className="font-semibold">{preview.subject}</div>
          <ul className="mt-1 space-y-0.5 text-luna-muted">
            {preview.summary.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </div>
      )}
      {preview.smsText && (
        <div>
          <div className="text-luna-muted">Text message</div>
          <p className="font-mono text-[11.5px] leading-snug whitespace-pre-wrap break-all">{preview.smsText}</p>
          <div className={`mt-0.5 ${preview.smsSegments && preview.smsSegments > 1 ? 'text-amber-300' : 'text-luna-muted'}`}>
            {preview.smsChars} characters · {preview.smsSegments} segment{preview.smsSegments === 1 ? '' : 's'} (the real link may differ in length)
          </div>
        </div>
      )}
    </div>
  )
}

function Results({ results }: { results: ChannelResult[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {results.map((r) => (
        <li key={r.channel} className={r.sent ? 'text-emerald-300' : 'text-amber-300'}>{r.sent ? '✓ ' : '✕ '}{r.message}</li>
      ))}
    </ul>
  )
}

/** For screenshots and tests: every handler a no-op. */
export const NOOP_HANDLERS: BoothOfferDialogViewProps['on'] = {
  price: noop, booth: noop, expires: noop, payInFull: noop, email: noop, sms: noop, next: noop, back: noop, send: noop, close: noop,
}
