import { loadPayDetails } from '@/lib/pay/data'
import { bankKey, formatAbn, maskDetails } from '@/lib/pay/bank'
import { nightLabel } from '@/lib/pay/logic'
import { loadView } from '../load'
import { Card, KV, PromoterShell } from '../shell'
import { PayDetailsForm } from './form'

export const dynamic = 'force-dynamic'

/** Where a promoter is paid cash, and their ABN. */
export default async function PayDetails({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const details = await loadPayDetails(v.db, view.promoter.id)
  const row = details.rows.get(view.promoter.id)
  const mine = row ? maskDetails(row) : null
  const canSave = details.ready && !!bankKey()
  // Brisbane's date (UTC+10 all year), and a plain "saved" for the minute after saving.
  const savedOn = mine ? new Date(Date.parse(mine.updatedAt) + 10 * 3_600_000).toISOString().slice(0, 10) : ''
  const justSaved = !!mine && Date.now() - Date.parse(mine.updatedAt) < 60_000

  return (
    <PromoterShell layout="single" current="" q={v.q} back={{ href: '/promoter/earnings', label: 'Earnings' }} preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">Getting paid</h1>

      <Card label="On file">
        {mine ? (
          <div className="flex flex-col gap-1">
            <KV left="Account name" right={mine.accountName} />
            <KV left="Account" right={`ending ${mine.tail}`} />
            <KV left="ABN" right={mine.abn ? formatAbn(mine.abn) : 'None given'} />
            {justSaved && <p role="status" className="sc-lime m-0 mt-2 text-[14px] font-medium">Saved. Your cash will be paid to this account.</p>}
            <p className="sc-muted m-0 mt-2 text-[13px]">Saved {nightLabel(savedOn)}. Only the last three digits are ever shown.</p>
          </div>
        ) : (
          <p className="m-0">Nothing yet. Add your bank details to be paid cash. Luna VIP points don&apos;t need them.</p>
        )}
      </Card>

      {v.preview ? (
        <Card label="Bank details"><p className="sc-muted m-0">Only the promoter can enter or change these.</p></Card>
      ) : !canSave ? (
        <Card label="Bank details"><p className="m-0">Bank details can&apos;t be saved just yet. Luna is still setting this up.</p></Card>
      ) : (
        <Card label={mine ? 'Change them' : 'Your details'}>
          {mine && <p className="sc-muted m-0 mb-3 text-[14px]">To change anything, enter all of it again.</p>}
          <PayDetailsForm has={!!mine} abn={mine?.abn ? formatAbn(mine.abn) : ''} noAbn={mine?.noAbn ?? false} />
        </Card>
      )}

      <p className="sc-muted m-0 px-1 text-[13px] leading-[18px]">
        Your BSB and account number are locked away the moment you save: Luna&apos;s accounts team sees them only on the weekly bank run.
        Check them carefully. A payment sent to the wrong account can&apos;t always be got back.
      </p>
    </PromoterShell>
  )
}
