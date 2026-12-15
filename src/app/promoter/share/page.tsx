import Link from 'next/link'
import { CopyButton } from '@/components/CopyButton'
import { QRCode } from '@/components/QRCode'
import { SaveQR } from '@/components/SaveQR'
import { SignOut } from '@/components/SignOut'
import { whatsOnUrl } from '@/lib/venue-theme'
import { CopyLink } from '../copy-link'
import { loadView } from '../load'
import { Card, PromoterShell, ScoreIcon } from '../shell'

export const dynamic = 'force-dynamic'

export default async function Share({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const p = view.promoter
  const site = process.env.NEXT_PUBLIC_SITE_URL || ''
  const link = `${site}/p/${p.code}`
  const [{ data: venues }, { data: refs }] = await Promise.all([
    v.db.from('venues').select('name, slug').eq('active', true).order('name'),
    v.db.rpc('get_my_referrals', { p_promoter: p.id }),
  ])
  const onPages = (venues ?? []).flatMap((ven: { name: string; slug: string }) => {
    const url = whatsOnUrl(ven.slug)
    return url ? [{ name: ven.name, url }] : []
  })

  return (
    <PromoterShell current="/promoter/share" q={v.q} tier={view.tonight.tier} rateCents={view.earns ? view.tonight.rateCents : 0} preview={v.preview ? p.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">Share</h1>

      <Card label="Your guest list link">
        <CopyLink link={link} />
      </Card>

      <section className="sc-card flex flex-col items-center" aria-label="Your QR code">
        <div className="rounded-[16px] bg-white p-3"><QRCode value={link} size={190} /></div>
        <p className="sc-muted m-0 mb-3 mt-3 text-[14px]">Guests scan this to get on your list</p>
        <SaveQR qrValue={link} title={p.name} lines={[`Guestlist · /p/${p.code}`]} fileName="luna-promoter-qr.png" label="Save my QR" />
      </section>

      <Card label="One club only">
        <p className="sc-muted m-0 mb-2 text-[14px]">A link that opens straight on one club&apos;s list.</p>
        {(venues ?? []).map((ven: any, i: number) => (
          <div key={ven.slug} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
            <span className="min-w-0 truncate text-[15px] font-medium">{ven.name}</span>
            <CopyButton text={`${link}?v=${ven.slug}`} label="Copy link" />
          </div>
        ))}
      </Card>

      <Card label="Booths" right={<Link className="sc-link text-[14px]" href={`/promoter/booths${v.q}`}>Booth links</Link>}>
        <p className="m-0">Your code is <strong className="sc-lime font-semibold">{p.code}</strong>. {view.earns ? `A booth booked with it pays you ${view.settings.boothPct}% of what it prepays, once the booth arrives.` : 'A booth booked with it is counted to you.'}</p>
      </Card>

      <Card label="Refer a promoter">
        <p className="sc-muted m-0 mb-3 text-[14px]">When a new promoter signs up through your link and is approved, you get 2 bonus check-ins toward your tier.</p>
        <CopyLink link={`${site}/?ref=${p.code}`} />
        <p className="sc-muted m-0 mt-3 text-[14px]">{refs?.approved ?? 0} approved of {refs?.total ?? 0} referred · +{refs?.bonus_this_month ?? 0} this month</p>
      </Card>

      {/* Trent, 15 Dec 2026: What's On "doesnt go to the whats on pages in our
          instagram links". It opened the old in-app posts page; now it is each
          club's own page, the one in its Instagram bio. */}
      {onPages.length > 0 && (
        <Card label="What's On">
          <p className="sc-muted m-0 mb-2 text-[14px]">
            Each club&apos;s What&apos;s On page, the same one as the link in its Instagram bio. Sign-ups there don&apos;t go on your list: for that, share your own link.
          </p>
          {onPages.map(({ name, url }, i) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer"
              className={`flex min-h-[44px] items-center justify-between gap-3 py-2.5 no-underline ${i ? 'sc-rule' : ''}`}>
              <span className="min-w-0 truncate text-[15px] font-medium">{name}</span>
              <span className="sc-link flex shrink-0 items-center gap-1 text-[14px]">Open<ScoreIcon name="out" size={16} /></span>
            </a>
          ))}
        </Card>
      )}

      <Card label="More">
        <div className="flex flex-col gap-2">
          <a href="/promoter-guide.pdf" target="_blank" rel="noopener noreferrer" className="sc-btn sc-btn-line">Promoter Guide (PDF)</a>
          <Link href={`/promoter/how-you-earn${v.q}`} className="sc-btn sc-btn-line">How you earn</Link>
          {!v.preview && <div className="pt-1"><SignOut /></div>}
        </div>
      </Card>
    </PromoterShell>
  )
}
