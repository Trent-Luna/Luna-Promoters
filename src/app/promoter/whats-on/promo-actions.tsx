'use client'

import { useRef, useState } from 'react'
import { isIos } from '@/lib/promo'
import { ScoreIcon } from '../score-ui'

/** The poster as a file Photos and Instagram take: a webp is redrawn as a jpeg. */
async function posterFile(url: string): Promise<File | null> {
  const r = await fetch(url)
  if (!r.ok) return null
  const blob = await r.blob()
  const name = (r.headers.get('content-disposition') ?? '').match(/filename="([^"]+)"/)?.[1] ?? 'poster.jpg'
  if (/^image\/(jpeg|png)/i.test(blob.type)) return new File([blob], name, { type: blob.type })
  const src = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise<void>((ok, no) => { img.onload = () => ok(); img.onerror = () => no(new Error('unreadable')); img.src = src })
    const c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    c.getContext('2d')!.drawImage(img, 0, 0)
    const jpg = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.95))
    return jpg && new File([jpg], name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(src)
  }
}

/**
 * Share an event: the poster as a picture, with the caption and the
 * promoter's own link, through the phone's share sheet (Instagram, Messages,
 * WhatsApp...). Where a phone can't share a picture, it shares the caption
 * and link; where it can't share at all, it copies them. Save poster and Copy
 * caption are always there too.
 *
 * Save poster on an iPhone opens the share sheet with the picture alone, where
 * "Save Image" puts it in Photos: a download link there goes to Files at best,
 * and does nothing useful in the app. Everything else downloads the file.
 */
export function PromoActions({ poster, title, club, caption, link, earn }: {
  poster: string | null
  title: string
  club: string
  caption: string
  link: string
  /** What sharing this event earns, or null where points for sharing are off. */
  earn?: { venue: string; night: string; points: number; done: boolean } | null
}) {
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [earned, setEarned] = useState(!!earn?.done)
  // Kept once fetched, so a second tap opens the share sheet straight away.
  const file = useRef<File | null>(null)
  const posterUrl = poster ? `/api/promo/poster?src=${encodeURIComponent(poster)}&title=${encodeURIComponent(title)}&club=${encodeURIComponent(club)}` : null

  async function copy(text: string, said: string) {
    try { await navigator.clipboard.writeText(text); setNote(said) } catch { setNote("Couldn't copy. Press and hold the text instead.") }
  }

  /**
   * The share sheet was finished, so ask for the points. The phone never says
   * whether the post went up, only that the sheet wasn't closed. The server
   * decides, once per club per night; a failure here never spoils the share.
   */
  async function claim(said: string | null) {
    if (said) setNote(said)
    if (!earn || earned) return
    try {
      const r = await fetch('/api/promoter/share', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ venue: earn.venue, night: earn.night }),
      })
      if (!r.ok) throw new Error('not counted')
      const j = await r.json()
      setEarned(true)
      if (j.result === 'earned') setNote(`${j.points} Luna VIP points earned.${said ? ` ${said}` : ''}`)
    } catch {
      setNote("Shared, but the points didn't count. Tap Share again to try once more.")
    }
  }

  async function share() {
    setBusy(true)
    setNote(null)
    try {
      if (posterUrl && typeof navigator.canShare === 'function') {
        const f = file.current ?? (file.current = await posterFile(posterUrl).catch(() => null))
        if (f && navigator.canShare({ files: [f] })) {
          // The caption goes in the text: Instagram drops it, so it is also copied, ready to paste.
          await navigator.clipboard?.writeText(caption).catch(() => {})
          await navigator.share({ files: [f], text: caption })
          void claim('Caption copied too, ready to paste.')
          return
        }
      }
      if (typeof navigator.share === 'function') {
        await navigator.share({ text: caption, url: link })
        void claim(null)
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

  async function save() {
    if (!posterUrl) return
    setSaving(true)
    setNote(null)
    try {
      const f = file.current ?? (file.current = await posterFile(posterUrl).catch(() => null))
      if (!f) { setNote("The poster didn't load. Try again."); return }
      if (isIos(navigator.userAgent, navigator.maxTouchPoints)) {
        if (typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [f] })) {
          setNote('Press and hold the poster, then choose Save to Photos.')
          return
        }
        setNote('Choose Save Image to put it in Photos.')
        // The picture alone: with words beside it, some apps' sheets drop Save Image.
        await navigator.share({ files: [f] })
        setNote(null)
        return
      }
      const url = URL.createObjectURL(f)
      const a = document.createElement('a')
      a.href = url; a.download = f.name; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      setNote('Poster saved to your downloads.')
    } catch (e) {
      const name = (e as Error)?.name
      // A slow connection can use up the tap before the sheet opens. The
      // poster is here now, so the next tap works.
      setNote(name === 'AbortError' ? null : name === 'NotAllowedError' ? 'The poster is ready. Tap Save poster again.' : "That didn't save. Try again.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={share} disabled={busy} className="sc-btn min-h-[44px] px-4 text-[14px]">
          <ScoreIcon name="out" size={18} />{busy ? 'Opening' : 'Share'}
        </button>
        {posterUrl && (
          <button type="button" onClick={save} disabled={saving} className="sc-btn sc-btn-line min-h-[44px] px-4 text-[14px]">{saving ? 'Getting it' : 'Save poster'}</button>
        )}
        <button type="button" onClick={() => copy(caption, 'Caption and link copied.')} className="sc-btn sc-btn-line min-h-[44px] px-4 text-[14px]">Copy caption</button>
      </div>
      {earn && <p className={`m-0 text-[13px] ${earned ? 'sc-lime' : 'sc-muted'}`}>{earned ? `✓ ${earn.points} points earned for sharing this` : `Share it to earn ${earn.points} Luna VIP points`}</p>}
      {note && <p role="status" className="sc-muted m-0 text-[13px]">{note}</p>}
    </div>
  )
}
