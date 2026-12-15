'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { answerOffers } from '@/app/promoter/offers-actions'
import { allowPush, pushStatus, type PushStatus } from './native-setup'

/**
 * OFFERS FROM LUNA: a promoter's own yes or no to being sent offers and
 * incentives as notifications (Admin > Notifications).
 *
 * WHY IT IS ASKED, AND OFF UNTIL THEY SAY YES. Apple allows a promotional
 * notification only to somebody who opted in through words shown in the app,
 * and who can opt out in the app (App Review 4.5.4). So this is its own
 * switch, apart from "a guest of yours is in": the ask on the Tonight tab says
 * what it is for, and the switch lives on the Account page afterwards.
 *
 * INSIDE THE IPHONE APP ONLY, like everything in this folder: a browser has
 * no phone to notify, so there it renders nothing.
 */

const APP = 'Luna Promoters'
const BTN = 'inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 text-[15px] font-semibold disabled:opacity-60'
const BTN_ON = `${BTN} border border-[#c6f432]/50 text-[#c6f432] hover:bg-[#c6f432]/10`
const BTN_QUIET = `${BTN} border border-white/15 text-[#f4f4f0] hover:bg-white/[0.04]`

/** What offers are, in one line, wherever the phone is asked. */
export const OFFERS_REASON = 'Bonuses and incentives from Luna Group, sent to this phone as a notification now and then.'

/**
 * Turn offers on: Apple's own notifications prompt first if the phone has not
 * been asked yet, then the promoter's yes is saved.
 */
async function turnOn(): Promise<{ saved: boolean; phone: PushStatus }> {
  let phone = await pushStatus()
  if (phone === 'ask') phone = await allowPush()
  const { ok } = await answerOffers(true)
  return { saved: ok, phone }
}

/** The one-time ask, on the Tonight tab, until it is answered either way. */
export function OffersAsk() {
  const router = useRouter()
  const [phone, setPhone] = useState<PushStatus>('unavailable')
  const [busy, setBusy] = useState(false)
  const [gone, setGone] = useState(false)

  useEffect(() => { pushStatus().then(setPhone).catch(() => {}) }, [])
  if (phone === 'unavailable' || gone) return null

  const answer = async (on: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      if (on) await turnOn(); else await answerOffers(false)
      setGone(true)
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="Offers from Luna" className="rounded-[20px] border border-white/10 bg-[#141418] px-5 py-[18px] text-[#f4f4f0]">
      <p className="m-0 text-[16px] font-semibold">Offers from Luna</p>
      <p className="m-0 mt-1 text-[14px] leading-[20px] text-[#c9c9cf]">{OFFERS_REASON} You can switch them off any time under Account.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void answer(true)} disabled={busy} className={BTN_ON}>{busy ? 'Saving' : 'Turn on'}</button>
        <button type="button" onClick={() => void answer(false)} disabled={busy} className={BTN_QUIET}>No thanks</button>
      </div>
    </section>
  )
}

/** The switch on the Account page, under This phone. */
export function OffersSetting({ on }: { on: boolean }) {
  const router = useRouter()
  const [phone, setPhone] = useState<PushStatus>('unavailable')
  const [state, setState] = useState(on)
  const [busy, setBusy] = useState(false)

  useEffect(() => { pushStatus().then(setPhone).catch(() => {}) }, [])
  useEffect(() => { setState(on) }, [on])
  if (phone === 'unavailable') return null

  const flip = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (state) { if ((await answerOffers(false)).ok) setState(false) }
      else { const r = await turnOn(); if (r.saved) setState(true); setPhone(r.phone) }
      router.refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#141418] p-5">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-[#f4f4f0]">Offers from Luna</div>
        <p className="mt-1 text-[13px] leading-relaxed text-[#a6a6b0]">
          {state
            ? phone === 'on'
              ? `On: ${OFFERS_REASON.charAt(0).toLowerCase()}${OFFERS_REASON.slice(1)}`
              : `On, but notifications are off for this phone. To get them: Settings → ${APP} → Notifications.`
            : `Off. ${OFFERS_REASON}`}
        </p>
      </div>
      <button type="button" onClick={() => void flip()} disabled={busy} className={`${state ? BTN_QUIET : BTN_ON} shrink-0 text-[14px]`}>
        {busy ? 'Saving' : state ? 'Turn off' : 'Turn on'}
      </button>
    </div>
  )
}
