/**
 * Venue chats: the rules, with no database. Pure, so they are tested
 * (logic.test.ts) and the route and the pages use the same ones.
 *
 * Trent, 21 Dec 2026: "Let's do a chat for every venue". One chat per venue,
 * promoters and the Luna team together. It replaces the promoter WhatsApp
 * group chats; the WhatsApp channels stay as they are.
 */

/** Longest message, in characters. The table holds the same limit. */
export const MAX_BODY = 1000
/** A chat shows this many of its latest messages, and loads older ones on request. */
export const PAGE = 60
/** Most messages one person may send in a minute, so a stuck button can't flood a chat. */
export const PER_MINUTE = 12
/** A phone is told about a busy chat at most this often. */
export const NOTIFY_GAP_MS = 10 * 60 * 1000
/** How often an open chat asks for new messages. */
export const POLL_MS = 4000

export type Who = 'promoter' | 'team'

/** The house rules pinned above every chat. Queensland's rules on promoting drinks apply here too. */
export const CHAT_RULES =
  'Be good to each other. No drink prices, specials or free-drink offers in here, the same rules as our socials. The Luna team can remove messages. Tap Report on anything that crosses the line.'

/** Why a message was reported. The table holds the same list. */
export const REPORT_REASONS = [
  { key: 'abuse', label: 'Abuse or bullying' },
  { key: 'sexual', label: 'Sexual or offensive' },
  { key: 'spam', label: 'Spam or a scam' },
  { key: 'other', label: 'Something else' },
] as const
export type ReportReason = (typeof REPORT_REASONS)[number]['key']
export const isReportReason = (r: unknown): r is ReportReason => REPORT_REASONS.some(x => x.key === r)

/**
 * Slurs that never go into a chat. Short on purpose: ordinary swearing is
 * left to people and the Luna team, and only whole words match, so a suburb
 * or a surname is never caught.
 */
const SLURS = /\b(?:n[i1]gg(?:er|a)s?|f[a@]gg?[o0]ts?|k[i1]kes?|ch[i1]nks?|sp[i1]cs?|tr[a@]nn(?:y|ies)|r[e3]t[a@]rds?|c[o0]{2}ns?|ab[o0]s?|g[o0]{2}ks?|p[a@]kis?)(?![\w])/i
export function hasSlur(body: string): boolean {
  return SLURS.test(body)
}

/**
 * A message as typed, made ready to store: trimmed, runs of blank lines
 * squeezed to one, and null if nothing is left or it is too long.
 */
export function cleanBody(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!s || s.length > MAX_BODY) return null
  return s
}

/** "Jess M." from a full name; never the full surname. */
export function chatName(fullName: string | null | undefined): string {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Promoter'
  const first = parts[0]
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  const name = last ? `${first} ${last[0].toUpperCase()}.` : first
  return name.slice(0, 60)
}

/** A team member's name as shown: first name, then "Luna team" is shown beside it. */
export function teamName(fullName: string | null | undefined, email: string | null | undefined): string {
  const first = (fullName ?? '').trim().split(/\s+/)[0]
  if (first) return first.slice(0, 60)
  const local = (email ?? '').split('@')[0]
  return local ? (local[0].toUpperCase() + local.slice(1)).slice(0, 60) : 'Luna team'
}

export interface Chatter {
  /** The Luna team: an admin. Sees every venue, posts, pins and removes. */
  team: boolean
  /** An approved promoter with a login. Sees every venue and posts unless muted. */
  promoter: boolean
  muted: boolean
}

/** Who may read the chats at all. */
export function canRead(c: Chatter): boolean {
  return c.team || c.promoter
}

/** Who may post. A muted promoter can still read. */
export function canPost(c: Chatter): boolean {
  return c.team || (c.promoter && !c.muted)
}

/** Only the Luna team pins, removes and mutes. */
export function canModerate(c: Chatter): boolean {
  return c.team
}

/**
 * Whether somebody may block the writer of a message: a promoter may block
 * another promoter. The Luna team's messages can't be blocked, because that is
 * where changes to a night are posted, but they can be reported.
 */
export function canBlock(c: Chatter, m: { kind: Who; mine: boolean }): boolean {
  return !c.team && c.promoter && !m.mine && m.kind === 'promoter'
}

/**
 * Whether a promoter's phone is told about a venue's chat when they have not
 * chosen: on for the venues they work, off for the rest.
 */
export function notifyByDefault(venueId: string, preferredVenueId: string | null, otherVenueIds: string[] | null): boolean {
  return venueId === preferredVenueId || (otherVenueIds ?? []).includes(venueId)
}

/**
 * Whether to buzz somebody's phone for a new message: never their own, never
 * when they have switched the chat off, never when they have read past it,
 * and once per NOTIFY_GAP_MS however busy the chat is.
 */
export function shouldNotify(p: {
  isAuthor: boolean
  /** They have blocked whoever wrote it. */
  blocked?: boolean
  notify: boolean
  lastReadAt: number | null
  lastNotifiedAt: number | null
  messageAt: number
}): boolean {
  if (p.isAuthor || p.blocked || !p.notify) return false
  if (p.lastReadAt !== null && p.lastReadAt >= p.messageAt) return false
  if (p.lastNotifiedAt !== null && p.messageAt - p.lastNotifiedAt < NOTIFY_GAP_MS) return false
  return true
}

/** The notification for a new message: the venue as the title, "Jess M.: ..." as the line. */
export function chatAlert(venueName: string, slug: string, authorName: string, body: string): { title: string; body: string; url: string; threadId: string } {
  const line = body.replace(/\s+/g, ' ').trim()
  const short = line.length > 120 ? `${line.slice(0, 117).trimEnd()}...` : line
  return { title: `${venueName} chat`, body: `${authorName}: ${short}`, url: `/promoter/chat/${slug}`, threadId: `chat-${slug}` }
}

/**
 * Venues in the order a promoter sees them: the one they work first, then
 * their other venues, then the rest by name.
 */
export function orderRooms<T extends { id: string; name: string }>(venues: T[], preferredVenueId: string | null, otherVenueIds: string[] | null): T[] {
  const rank = (v: T) => (v.id === preferredVenueId ? 0 : (otherVenueIds ?? []).includes(v.id) ? 1 : 2)
  return [...venues].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID.test(s)

/** "10:42pm" today, "Sat 10:42pm" this week, "19 Dec" before that; Brisbane time. */
export function chatTime(iso: string, nowMs: number): string {
  const t = Date.parse(iso)
  if (!Number.isFinite(t)) return ''
  const tz = 'Australia/Brisbane'
  const clock = new Intl.DateTimeFormat('en-AU', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true })
    .format(t).replace(/\s/g, '').toLowerCase()
  const day = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(ms)
  if (day(t) === day(nowMs)) return clock
  if (nowMs - t < 6 * 86_400_000) {
    const wd = new Intl.DateTimeFormat('en-AU', { timeZone: tz, weekday: 'short' }).format(t)
    return `${wd} ${clock}`
  }
  return new Intl.DateTimeFormat('en-AU', { timeZone: tz, day: 'numeric', month: 'short' }).format(t)
}
