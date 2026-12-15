'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { requestConciergeReward } from './actions'

/** Copy link / Share, in the promoter app's lime. */
export function ShareButtons({ link }: { link: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch {}
  }
  async function share() {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null
    if (nav?.share) {
      try { await nav.share({ title: 'Luna Group venues', text: 'Book a table, join the guest list or enquire about a VIP booth:', url: link }) } catch {}
    } else { await copy() }
  }
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <button type="button" onClick={copy} className="sc-btn !min-h-[44px] !rounded-[9px]">{copied ? 'Copied' : 'Copy link'}</button>
      <button type="button" onClick={share} className="sc-btn sc-btn-line !min-h-[44px] !rounded-[9px]">Share</button>
    </div>
  )
}

const REQUEST_ERRORS: Record<string, string> = {
  not_enough_points: 'Not enough points for that yet.',
  not_available: 'That reward is no longer available.',
  not_concierge: 'Only an approved concierge can ask for rewards.',
}

/** Request reward, or "Not enough pts yet" when the balance does not cover it. */
export function RequestReward({ rewardId, affordable, demo = false }: { rewardId: string; affordable: boolean; demo?: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  if (!affordable) {
    return <button type="button" disabled className="sc-btn mt-2.5 !min-h-[38px] w-full !rounded-[9px] !opacity-100" style={{ background: '#1d1d24', color: '#6b6b74' }}>Not enough pts yet</button>
  }
  if (msg?.ok) return <p role="status" className="sc-lime mt-2.5 text-[14px] font-medium">{msg.text}</p>
  return (
    <>
      <button type="button" disabled={pending || demo} className="sc-btn mt-2.5 !min-h-[38px] w-full !rounded-[9px]"
        onClick={() => start(async () => {
          const r = await requestConciergeReward(rewardId)
          if (r.ok) { setMsg({ ok: true, text: 'Requested. The Luna team will be in touch.' }); router.refresh() }
          else setMsg({ ok: false, text: REQUEST_ERRORS[r.error ?? ''] ?? 'Could not send that request. Please try again.' })
        })}>
        {pending ? 'Sending…' : 'Request reward'}
      </button>
      {msg && !msg.ok && <p role="alert" className="sc-coral mt-2 text-[13px]">{msg.text}</p>}
    </>
  )
}
