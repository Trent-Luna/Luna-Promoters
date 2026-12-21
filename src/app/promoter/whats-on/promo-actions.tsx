'use client'

import { useState } from 'react'
import { ScoreIcon } from '../score-ui'

/**
 * Share an event: the poster as a picture, with the caption and the
 * promoter's own link, through the phone's share sheet (Instagram, Messages,
 * WhatsApp...). Where a phone can't share a picture, it shares the caption
 * and link; where it can't share at all, it copies them. Save poster and Copy
 * caption are always there too.
 */
export function PromoActions({ poster, title, club, caption, link }: {
  poster: string | null
  title: string
  club: string
  caption: string
  link: string
}) {
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const posterUrl = poster ? `/api/promo/poster?src=${encodeURIComponent(poster)}&title=${encodeURIComponent(title)}&club=${encodeURIComponent(club)}` : null

  async function copy(text: string, said: string) {
    try { await navigator.clipboard.writeText(text); setNote(said) } catch { setNote("Couldn't copy. Press and hold the text instead.") }
  }

  async function share() {
    setBusy(true)
    setNote(null)
    try {
      if (posterUrl && typeof navigator.canShare === 'function') {
        const r = await fetch(posterUrl)
        if (r.ok) {
          const blob = await r.blob()
          const name = (r.headers.get('content-disposition') ?? '').match(/filename="([^"]+)"/)?.[1] ?? 'poster.jpg'
          const file = new File([blob], name, { type: blob.type })
          if (navigator.canShare({ files: [file] })) {
            // The caption goes in the text: Instagram drops it, so it is also copied, ready to paste.
            await navigator.clipboard?.writeText(caption).catch(() => {})
            await navigator.share({ files: [file], text: caption })
            setNote('Caption copied too, ready to paste.')
            return
          }
        }
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ text: caption, url: link })
        return
      }
      await copy(caption, 'Caption and link copied.')
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as Error)?.name !== 'AbortError') await copy(caption, "Sharing didn't open, so the caption and link are copied.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={share} disabled={busy} className="sc-btn min-h-[44px] px-4 text-[14px]">
          <ScoreIcon name="out" size={18} />{busy ? 'Opening' : 'Share'}
        </button>
        {posterUrl && (
          <a href={`${posterUrl}&download=1`} className="sc-btn sc-btn-line min-h-[44px] px-4 text-[14px]">Save poster</a>
        )}
        <button type="button" onClick={() => copy(caption, 'Caption and link copied.')} className="sc-btn sc-btn-line min-h-[44px] px-4 text-[14px]">Copy caption</button>
      </div>
      {note && <p role="status" className="sc-muted m-0 text-[13px]">{note}</p>}
    </div>
  )
}
