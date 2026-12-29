'use client'

import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { deleteMyAccount, type DeleteState } from './actions'

const FIRST: DeleteState = { error: '' }
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`

function Confirm() {
  const { pending } = useFormStatus()
  return (
    <button disabled={pending}
      className="min-h-[48px] flex-1 rounded-[14px] bg-[#ff8672] px-5 text-[15px] font-semibold text-[#0a0a0c] disabled:opacity-60">
      {pending ? 'Deleting' : 'Delete my account'}
    </button>
  )
}

/**
 * Account > Delete my account (Apple 5.1.1(v); src/lib/account-deletion.ts).
 *
 * Two steps on purpose: the first tap only opens the password box, so nobody
 * deletes an account by brushing the screen. The words say plainly what goes,
 * what Luna keeps, and what money is and is not still paid. Colours are
 * written out because the card shows in both of this site's looks.
 */
export function DeleteAccountCard({ cashCents, creditCents, payLive }: { cashCents: number; creditCents: number; payLive: boolean }) {
  const [open, setOpen] = useState(false)
  const [state, action] = useFormState(deleteMyAccount, FIRST)
  return (
    <section aria-label="Delete my account" className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#141418] p-5 text-[#f4f4f0]">
      <h2 className="m-0 text-[15px] font-semibold">Delete my account</h2>
      <p className="m-0 text-[14px] leading-relaxed text-[#c9c9cf]">
        This removes your login and your details: name, email, mobile, date of birth, socials, your promoter link and
        QR code, and your bank details and ABN.
      </p>
      <p className="m-0 text-[14px] leading-relaxed text-[#c9c9cf]">
        Luna keeps its records of the guests you brought and what you were paid, without your name or contact details.
        Guests already on your list can still come.
      </p>
      {cashCents > 0 && (
        <p className="m-0 text-[14px] font-medium leading-relaxed">
          You have {money(cashCents)} approved and not yet paid. It will still be paid. Your bank details are kept until
          it is, then removed.
        </p>
      )}
      {creditCents > 0 && (
        <p className="m-0 text-[14px] font-medium leading-relaxed">
          You have {money(creditCents)} in credit approved and not yet added to your Luna VIP account. If you delete
          your account now, that credit is given up.
        </p>
      )}
      {payLive && (
        <p className="m-0 text-[14px] leading-relaxed text-[#c9c9cf]">
          Anything you have earned in a week that has not been approved yet is given up. So are points for sharing that haven&apos;t reached your Luna VIP account.
        </p>
      )}
      <p className="m-0 text-[14px] leading-relaxed text-[#c9c9cf]">This cannot be undone.</p>

      {!open ? (
        <button type="button" onClick={() => setOpen(true)}
          className="min-h-[48px] rounded-[14px] px-5 text-[15px] font-semibold text-[#ff8672]"
          style={{ boxShadow: 'inset 0 0 0 1px rgba(255,134,114,0.5)' }}>
          Delete my account…
        </button>
      ) : (
        <form action={action} className="flex flex-col gap-3 rounded-[14px] p-3.5" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,134,114,0.5)' }}>
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-[#c9c9cf]">Enter your password to delete your account</span>
            <input name="password" type="password" required autoComplete="current-password"
              className="min-h-[48px] w-full rounded-[12px] bg-[#1d1d24] px-3.5 text-[16px] text-[#f4f4f0] outline-none"
              style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.10)' }} />
          </label>
          {state.error && <p role="alert" className="m-0 text-[14px] font-medium text-[#ff8672]">{state.error}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Confirm />
            <button type="button" onClick={() => setOpen(false)}
              className="min-h-[48px] flex-1 rounded-[14px] px-5 text-[15px] font-semibold text-[#f4f4f0]"
              style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.10)' }}>
              Keep my account
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
