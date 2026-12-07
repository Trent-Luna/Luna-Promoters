import { FOLLOW_BUTTON, FOLLOW_TEXT, WHATSAPP_GLYPH, WHATSAPP_GREEN, followBarHref } from '@/lib/whatsapp-link'

/**
 * The slim "Follow on WhatsApp" bar under Save QR / Add to calendar (Trent,
 * 7 Dec 2026). The whole bar is the link; the button is a styled span. Panel,
 * line and ink are the venue's own. Renders nothing without a real channel.
 */
export function FollowBar({ url, panel, line, ink }: { url: string | null | undefined; panel: string; line: string; ink: string }) {
  const href = followBarHref(url, 'guest_pass')
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[10px] border px-3 py-2.5 no-underline"
      style={{ background: panel, borderColor: line }}>
      <span className="flex min-w-0 flex-auto items-center gap-2">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="block shrink-0">
          <path fill={WHATSAPP_GREEN} d={WHATSAPP_GLYPH} />
        </svg>
        <span className="text-[13px] leading-[1.35]" style={{ color: ink }}>{FOLLOW_TEXT}</span>
      </span>
      <span className="shrink-0 whitespace-nowrap rounded-[2px] px-[11px] py-1.5 text-xs font-bold text-white"
        style={{ background: WHATSAPP_GREEN }}>{FOLLOW_BUTTON}</span>
    </a>
  )
}
