import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// Every screen of the promoter app is drawn on the server, and the database
// is in Sydney (Supabase, ap-southeast-2). Until 15 Dec 2026 the server ran in
// Washington (Vercel's default, iad1; the response header read syd1::iad1), so
// every database read on every screen crossed the Pacific and back, and each
// tab sat on its loading screen for a second or more. Atlas and Reservations
// already run in Sydney.

describe('where the site runs', () => {
  it('runs its pages in Sydney, next to the database', () => {
    const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8'))
    expect(config.regions).toEqual(['syd1'])
  })
  it('keeps the party reminders cron', () => {
    const config = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8'))
    expect(config.crons).toEqual([{ path: '/api/cron/party-reminders', schedule: '0 4 * * *' }])
  })
})
