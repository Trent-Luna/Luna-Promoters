'use client'
import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import { savePayDetails, type PayDetailsState } from './actions'

const FIRST: PayDetailsState = { ok: false, message: '' }

function Save({ has }: { has: boolean }) {
  const { pending } = useFormStatus()
  return <button className="sc-btn w-full" disabled={pending}>{pending ? 'Saving' : has ? 'Replace my details' : 'Save my details'}</button>
}

const field = 'w-full rounded-[12px] px-3.5 text-[16px] text-luna-text outline-none min-h-[48px]'
const fieldStyle = { background: '#1d1d24', boxShadow: 'inset 0 0 0 1px var(--sc-line)' } as const

/**
 * Bank details and ABN. The numbers are typed fresh each time: what is on
 * file is never sent back to the browser, only its last three digits.
 */
export function PayDetailsForm({ has, abn, noAbn }: { has: boolean; abn: string; noAbn: boolean }) {
  const [state, action] = useFormState(savePayDetails, FIRST)
  const [none, setNone] = useState(noAbn)
  return (
    <form action={action} className="flex flex-col gap-3.5" autoComplete="off">
      <label className="flex flex-col gap-1.5">
        <span className="sc-lab">Name on the account</span>
        <input name="account_name" required maxLength={60} className={field} style={fieldStyle} autoComplete="off" />
      </label>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2.5">
        <label className="flex flex-col gap-1.5">
          <span className="sc-lab">BSB</span>
          <input name="bsb" required inputMode="numeric" placeholder="062-000" maxLength={7} className={field} style={fieldStyle} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="sc-lab">Account number</span>
          <input name="account" required inputMode="numeric" maxLength={12} className={field} style={fieldStyle} autoComplete="off" />
        </label>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="sc-lab">ABN</span>
        <input name="abn" inputMode="numeric" placeholder="11 digits" maxLength={14} defaultValue={abn} disabled={none} required={!none}
          className={field} style={{ ...fieldStyle, opacity: none ? 0.5 : 1 }} autoComplete="off" />
      </label>
      <label className="flex min-h-[44px] items-center gap-3 text-[15px]">
        <input type="checkbox" name="no_abn" checked={none} onChange={e => setNone(e.target.checked)} className="h-5 w-5" style={{ accentColor: '#c6f432' }} />
        <span>I don&apos;t have an ABN</span>
      </label>
      {none && (
        <p className="sc-muted m-0 text-[13px] leading-[18px]">
          That&apos;s fine to save. Luna may need to check a detail with you before your first cash payment, or hold tax from it. Luna VIP points aren&apos;t affected.
        </p>
      )}
      {state.message && (
        <p role="status" className={`m-0 text-[14px] font-medium ${state.ok ? 'sc-lime' : 'sc-coral'}`}>{state.message}</p>
      )}
      <Save has={has} />
    </form>
  )
}
