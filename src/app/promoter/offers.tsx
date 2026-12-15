import { nightLabel } from '@/lib/pay/logic'
import type { OfferMessage } from '@/lib/push/offers'

/**
 * Messages from Luna on the Tonight tab (Admin > Notifications). Everybody a
 * message is addressed to sees it here, whether or not their phone was
 * notified, until it comes off.
 */
export function OfferCards({ offers }: { offers: OfferMessage[] }) {
  if (offers.length === 0) return null
  return (
    <>
      {offers.map(o => (
        <section key={o.id} aria-label="From Luna" className="sc-card" style={{ boxShadow: 'inset 0 0 0 1px var(--sc-lime)' }}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="sc-lab m-0" style={{ color: 'var(--sc-lime)' }}>From Luna</h2>
            <span className="sc-muted text-[13px]">{nightLabel(new Date(Date.parse(o.sentAt) + 10 * 3_600_000).toISOString().slice(0, 10))}</span>
          </div>
          <p className="m-0 mt-2 break-words text-[17px] font-semibold leading-[22px]">{o.title}</p>
          <p className="m-0 mt-1 break-words text-[15px] leading-[21px]">{o.body}</p>
        </section>
      ))}
    </>
  )
}
