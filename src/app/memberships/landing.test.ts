import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MembershipLanding } from './landing'

describe('MembershipLanding', () => {
  const html = renderToStaticMarkup(createElement(MembershipLanding))

  it('does not show the Close Friends tile', () => {
    expect(html).not.toContain('Close Friends')
    expect(html).not.toContain('/memberships/close-friends')
  })

  it('still shows the other memberships', () => {
    for (const href of ['/memberships/promoter', '/memberships/university', '/memberships/dj', '/memberships/staff']) {
      expect(html).toContain(`href="${href}"`)
    }
  })
})
