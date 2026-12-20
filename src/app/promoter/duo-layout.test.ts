import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// iPhone Duo (Trent, 21 Dec 2026: "optimized whether your holding it vertical
// or horizontal"). The layout is CSS only, so what is checked here is that the
// rules exist and the frame uses them; the screenshots are in the PR.
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const css = read('src/app/globals.css')

describe('the promoter app on a wide or sideways screen', () => {
  it('stays a phone column until the screen is wide, then grows', () => {
    expect(css).toMatch(/\.lp-frame \{ max-width: 520px; \}/)
    expect(css).toMatch(/@media \(min-width: 640px\) \{\s*\.lp-frame \{ max-width: 1040px; \}/)
  })
  it('uses two columns only where there is height for them, with the gap over the fold', () => {
    expect(css).toMatch(/@media \(min-width: 640px\) and \(min-height: 560px\) \{\s*\.lp-main\.lp-cols \{ display: block; columns: 2; column-gap: 40px;/)
    expect(css).toMatch(/break-inside: avoid/)
  })
  it('moves the tabs to a side rail on a touch screen on its side, never for a mouse', () => {
    expect(css).toMatch(/@media \(orientation: landscape\) and \(pointer: coarse\) \{\s*\.lp-tabs \{/)
  })
  it('wires the frame, the main area and the tab bar to those rules', () => {
    const shell = read('src/app/promoter/shell.tsx')
    expect(shell).toContain('lp-frame')
    expect(shell).toContain("layout === 'single' ? 'lp-single' : 'lp-cols'")
    expect(shell).not.toContain('max-w-[520px] flex-col')
    expect(read('src/app/promoter/tab-bar.tsx')).toContain('lp-tabs fixed')
    expect(read('src/app/promoter/loading.tsx')).toContain('lp-frame')
  })
  it('keeps the long list and the form in one readable column', () => {
    expect(read('src/app/promoter/guests/page.tsx')).toContain('<PromoterShell layout="single"')
    expect(read('src/app/promoter/pay-details/page.tsx')).toContain('<PromoterShell layout="single"')
  })
})
