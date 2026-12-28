import { sendEmail, type SendResult } from './send'
import { buttons, footer, header, intro, lunaSkin, para, shell, siteUrl } from './blocks'

/**
 * The page a reset email opens. The token is only used when the new password
 * is submitted, so an email scanner that opens the link first (Microsoft's
 * Safe Links does) uses nothing up. Always our own address, never one taken
 * from the request.
 */
export function resetLink(tokenHash: string): string {
  return `${siteUrl()}/auth/reset?t=${encodeURIComponent(tokenHash)}`
}

/** The same email as docs/email-templates/reset-password.html, sent by us. */
export function passwordResetEmail(tokenHash: string): { subject: string; html: string } {
  const s = lunaSkin(siteUrl())
  const subject = 'Reset your Luna Group password'
  const html = shell(s, subject, 'Choose a new password for your promoter login.', [
    header(s),
    intro(s, {
      kicker: 'Promoters · your login',
      headline: 'Reset your password',
      lead: 'Tap below to choose a new password for your promoter login.',
      top: 22,
    }),
    buttons(s, ['Choose a new password', resetLink(tokenHash)]),
    para(s, 'Didn&rsquo;t ask for this? Ignore this email and your password stays the same.', { top: 16, size: 13 }),
    footer(s, 'Sent because a password reset was asked for on this Luna Group login.', { sisters: false }),
  ])
  return { subject, html }
}

export function sendPasswordReset(to: string, tokenHash: string): Promise<SendResult> {
  const m = passwordResetEmail(tokenHash)
  return sendEmail(to, m.subject, m.html)
}
