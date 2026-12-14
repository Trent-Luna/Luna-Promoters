'use client'
import { useState } from 'react'

/**
 * "Remind them": opens the phone's own share sheet with a message and the
 * promoter's link, for the promoter to send to their own guests. Luna sends
 * nothing: no email or text leaves the app.
 */
export function Nudge({ link, venue, count }: { link: string; venue: string; count: number }) {
  const [copied, setCopied] = useState(false)
  const text = `Doors are open${venue ? ` at ${venue}` : ''} and you're on my list. Show your QR at the door. Lost it? ${link}`
  async function go() {
    if (navigator.share) {
      try { await navigator.share({ text }); return } catch { /* closed the sheet */ }
    }
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch {}
  }
  return (
    <div>
      <button type="button" onClick={go} className="sc-btn sc-btn-line w-full">
        {copied ? 'Message copied' : `Remind the ${count} not here yet`}
      </button>
      <p className="sc-muted m-0 mt-2 text-[13px]">Opens a message for you to send yourself. Luna doesn&apos;t text or email your guests from here.</p>
    </div>
  )
}
