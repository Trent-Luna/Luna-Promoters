import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CHAT_RULES, MAX_BODY, NOTIFY_GAP_MS, canBlock, canModerate, canPost, canRead, chatAlert, chatName, cleanBody, hasSlur, isReportReason,
  notifyByDefault, orderRooms, shouldNotify, teamName,
} from './logic'

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../../..', p), 'utf8')

describe('who may do what', () => {
  const nobody = { team: false, promoter: false, muted: false }
  const promoter = { team: false, promoter: true, muted: false }
  const muted = { team: false, promoter: true, muted: true }
  const team = { team: true, promoter: false, muted: false }
  it('reads: promoters and the team, nobody else', () => {
    expect([nobody, promoter, muted, team].map(canRead)).toEqual([false, true, true, true])
  })
  it('posts: a muted promoter reads but does not post', () => {
    expect([nobody, promoter, muted, team].map(canPost)).toEqual([false, true, false, true])
  })
  it('moderates: the team only', () => {
    expect([nobody, promoter, muted, team].map(canModerate)).toEqual([false, false, false, true])
  })
})

describe('a message', () => {
  it('is trimmed and blank lines squeezed', () => {
    expect(cleanBody('  hi\r\n\n\n\nthere  ')).toBe('hi\n\nthere')
  })
  it('is refused when empty, not text, or too long', () => {
    expect(cleanBody('   ')).toBeNull()
    expect(cleanBody(42)).toBeNull()
    expect(cleanBody('x'.repeat(MAX_BODY + 1))).toBeNull()
    expect(cleanBody('x'.repeat(MAX_BODY))).toHaveLength(MAX_BODY)
  })
})

describe('names', () => {
  it('a promoter is first name and initial, never the surname', () => {
    expect(chatName('jess  Marlow ')).toBe('jess M.')
    expect(chatName('Sam Lee Smith')).toBe('Sam S.')
    expect(chatName('Cher')).toBe('Cher')
    expect(chatName('')).toBe('Promoter')
  })
  it('the team is a first name', () => {
    expect(teamName('Trent Redman', 'trent@lunagroup.com.au')).toBe('Trent')
    expect(teamName(null, 'ops@lunagroup.com.au')).toBe('Ops')
  })
})

describe('notifications', () => {
  const base = { isAuthor: false, notify: true, lastReadAt: null, lastNotifiedAt: null, messageAt: 1_000_000_000 }
  it('default on for the venues a promoter works, off for the rest', () => {
    expect(notifyByDefault('a', 'a', [])).toBe(true)
    expect(notifyByDefault('b', 'a', ['b'])).toBe(true)
    expect(notifyByDefault('c', 'a', ['b'])).toBe(false)
    expect(notifyByDefault('c', null, null)).toBe(false)
  })
  it('never the author, never when switched off, never when already read', () => {
    expect(shouldNotify(base)).toBe(true)
    expect(shouldNotify({ ...base, isAuthor: true })).toBe(false)
    expect(shouldNotify({ ...base, notify: false })).toBe(false)
    expect(shouldNotify({ ...base, lastReadAt: base.messageAt })).toBe(false)
  })
  it('at most once per gap however busy the chat is', () => {
    expect(shouldNotify({ ...base, lastNotifiedAt: base.messageAt - NOTIFY_GAP_MS + 1 })).toBe(false)
    expect(shouldNotify({ ...base, lastNotifiedAt: base.messageAt - NOTIFY_GAP_MS })).toBe(true)
  })
  it('says the venue, the short name and the start of the message, and opens that chat', () => {
    const a = chatAlert('Eclipse', 'eclipse', 'Jess M.', 'x'.repeat(300))
    expect(a.title).toBe('Eclipse chat')
    expect(a.body.startsWith('Jess M.: ')).toBe(true)
    expect(a.body.length).toBeLessThanOrEqual(9 + 120)
    expect(a.url).toBe('/promoter/chat/eclipse')
  })
})

describe('the list of chats', () => {
  it('the venue they work first, then their others, then by name', () => {
    const v = [{ id: '1', name: 'Pump' }, { id: '2', name: 'Eclipse' }, { id: '3', name: 'After Dark' }, { id: '4', name: 'Su Casa' }]
    expect(orderRooms(v, '4', ['1']).map(x => x.name)).toEqual(['Su Casa', 'Pump', 'After Dark', 'Eclipse'])
  })
})

describe('the house rules', () => {
  it('say no drink prices, specials or free drinks (Queensland rules, as on our socials)', () => {
    expect(CHAT_RULES).toMatch(/No drink prices, specials or free-drink offers/)
  })
})

describe('report, block and the word filter', () => {
  const promoter = { team: false, promoter: true, muted: false }
  it('a promoter blocks another promoter, muted or not; never themselves or the Luna team', () => {
    expect(canBlock(promoter, { kind: 'promoter', mine: false })).toBe(true)
    expect(canBlock({ ...promoter, muted: true }, { kind: 'promoter', mine: false })).toBe(true)
    expect(canBlock(promoter, { kind: 'promoter', mine: true })).toBe(false)
    expect(canBlock(promoter, { kind: 'team', mine: false })).toBe(false)
    expect(canBlock({ team: true, promoter: false, muted: false }, { kind: 'promoter', mine: false })).toBe(false)
  })
  it('reasons are the ones the table takes', () => {
    const sql = read('supabase/migrations/0069_chat_reports_blocks.sql')
    for (const r of ['abuse', 'sexual', 'spam', 'other']) {
      expect(isReportReason(r)).toBe(true)
      expect(sql).toContain(`'${r}'`)
    }
    expect(isReportReason('nope')).toBe(false)
  })
  it('the filter stops slurs and leaves ordinary talk alone', () => {
    expect(hasSlur('you f4ggot'.replace('4', 'a'))).toBe(true)
    for (const ok of ['Meet at the raccoon mural', 'spicy margs', 'about to head in', 'Pakistan v Australia', 'this queue is shit', 'cocoon', 'retardant foam']) expect(hasSlur(ok)).toBe(false)
  })
  it('a blocked person never buzzes the blocker', () => {
    const p = { isAuthor: false, notify: true, lastReadAt: null, lastNotifiedAt: null, messageAt: 1 }
    expect(shouldNotify(p)).toBe(true)
    expect(shouldNotify({ ...p, blocked: true })).toBe(false)
  })
  it('the new tables are server only', () => {
    const sql = read('supabase/migrations/0069_chat_reports_blocks.sql')
    for (const t of ['venue_chat_reports', 'venue_chat_blocks']) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`))
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${t}\\s+from anon, authenticated`))
    }
    expect(sql).not.toMatch(/create policy/i)
  })
})

describe('the gates', () => {
  const route = read('src/app/api/chat/route.ts')
  it('the route takes who is asking from the session, never the request', () => {
    expect(route).toMatch(/const s = await getSession\(\)/)
    expect(route).toMatch(/resolveChatter\(db, s\)/)
    expect(route).not.toMatch(/userId: b\.|promoterId: b\./)
  })
  it('reading, posting and moderating are each checked', () => {
    expect(route).toMatch(/canRead\(me\.chatter\)/)
    expect(route).toMatch(/canPost\(w\.me\.chatter\)/)
    expect(route).toMatch(/canModerate\(w\.me\.chatter\)/)
  })
  it('the tables are server only: RLS on, nothing granted to the browser', () => {
    const sql = read('supabase/migrations/0068_venue_chats.sql')
    for (const t of ['venue_chat_messages', 'venue_chat_reads', 'venue_chat_prefs', 'venue_chat_mutes']) {
      expect(sql).toContain(`alter table public.${t}`)
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${t}\\s+from anon, authenticated`))
    }
    expect(sql).not.toMatch(/create policy/i)
  })
  it('the admin pages are admins only', () => {
    for (const p of ['src/app/admin/chats/page.tsx', 'src/app/admin/chats/[venue]/page.tsx']) {
      expect(read(p)).toMatch(/if \(!hasRole\(s, 'admin'\)\) redirect/)
    }
  })
  it('the chat screen never imports the server-only shell', () => {
    expect(read('src/app/promoter/chat/chat-room.tsx')).not.toMatch(/from '\.\.\/shell'/)
    expect(read('src/app/promoter/chat/chat-room.tsx')).toMatch(/import type \{ ChatMessage \} from '@\/lib\/chat\/data'/)
  })
})
