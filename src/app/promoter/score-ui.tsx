import type { ReactNode } from 'react'
import type { TierName } from '@/lib/pay/logic'

// The promoter screens' small pieces: icons, tier colours, cards and rows.
//
// Their own file because a client component (live-tonight.tsx) uses them,
// and shell.tsx reads the session (next/headers), which a client component
// must never import, even through another file: the build fails. shell.tsx
// re-exports everything here, so server pages keep importing from './shell'.
// Client components import from here, never from './shell'
// (score-ui.test.ts holds that).

const ICONS: Record<string, ReactNode> = {
  tonight: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  guests: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" /><path d="M18 14.8c2 .7 3.2 2.4 3.6 5.2" /></>,
  booths: <><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" /><path d="M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z" /><path d="M5 18v2M19 18v2" /></>,
  earnings: <><circle cx="12" cy="12" r="9" /><path d="M12 6.5v11" /><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-2.8.8-2.8 2s1.1 1.7 2.8 2 2.8.9 2.8 2.1-1.2 1.9-2.8 1.9c-1.4 0-2.5-.5-3-1.5" /></>,
  share: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM18 18h3v3h-3z" /></>,
  // A calendar page with a star: the What's On tab.
  whatson: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><path d="M12 12.2l1.1 2.2 2.4.35-1.75 1.7.42 2.4L12 17.7l-2.17 1.15.42-2.4-1.75-1.7 2.4-.35z" /></>,
  // A speech bubble: the Chat tab.
  chat: <path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  // The way into a row that opens: a past night on Guests.
  next: <path d="M9 5l7 7-7 7" />,
  // Leaves the app for another page: each club's What's On on Share.
  out: <path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  // Two arrows, one each way: the admin/promoter switch.
  swap: <path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" />,
}

export function ScoreIcon({ name, size = 22, sw = 1.8 }: { name: keyof typeof ICONS | string; size?: number; sw?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>
  )
}

export const TIER_DOT: Record<TierName, string> = { bronze: '#d9a47a', silver: '#d3d8e0', gold: '#efcb68', elite: '#c6f432' }
export const tierWord = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** A label on the left, a figure on the right. */
export function KV({ left, right, strong, lime }: { left: ReactNode; right: ReactNode; strong?: boolean; lime?: boolean }) {
  return (
    <div className="sc-kv">
      <span className={strong ? 'font-semibold' : 'sc-muted'}>{left}</span>
      <span className={lime ? 'sc-lime' : ''} style={strong ? { fontWeight: 600 } : undefined}>{right}</span>
    </div>
  )
}

export function Card({ label, right, children, className = '' }: { label?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={`sc-card ${className}`}>
      {(label || right) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {label && <h2 className="sc-lab m-0">{label}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}
