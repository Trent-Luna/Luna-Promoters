import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// shell.tsx reads the session (next/headers). A client component that
// imports it, even for an icon, fails the production build with "You're
// importing a component that needs next/headers" (found 15 Dec 2026, when
// the admin/promoter switch put the session lookup into the shell). Client
// components take the shared pieces from score-ui.tsx instead.

const SRC = path.resolve(__dirname, '../..')

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : files(p)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : []
  })
}

describe('the promoter shell stays out of client components', () => {
  const clients = files(SRC).filter(f => /^\s*['"]use client['"]/.test(fs.readFileSync(f, 'utf8')))

  it('finds the client components it is guarding', () => {
    expect(clients.some(f => f.endsWith(path.join('promoter', 'live-tonight.tsx')))).toBe(true)
  })

  it('no client component imports the shell', () => {
    const offenders = clients.filter(f =>
      /from\s+['"](\.\/shell|\.\.\/shell|@\/app\/promoter\/shell)['"]/.test(fs.readFileSync(f, 'utf8')))
    expect(offenders.map(f => path.relative(SRC, f))).toEqual([])
  })

  it('the client-safe pieces import nothing from the server', () => {
    const ui = fs.readFileSync(path.join(SRC, 'app/promoter/score-ui.tsx'), 'utf8')
    const imports = ui.split('\n').filter(l => /^\s*import\s/.test(l))
    expect(imports.length).toBeGreaterThan(0)
    for (const line of imports) expect(line).not.toMatch(/@\/lib\/auth|next\/headers|supabase|\.\/shell/)
  })
})
