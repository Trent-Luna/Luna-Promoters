import { CopyButton } from '@/components/CopyButton'
import { nightLabel } from '@/lib/pay/logic'
import { clubsWithPages, nightLink, promoterWeek } from '@/lib/whats-on'
import { loadThisWeek } from '@/lib/whats-on-load'
import { promoCaption } from '@/lib/promo'
import { SHARE_POINTS, shareKey } from '@/lib/share/logic'
import { loadShares } from '@/lib/share/store'
import { loadView } from '../load'
import { Card, PromoterShell, ScoreIcon } from '../shell'
import { PromoActions } from './promo-actions'

export const dynamic = 'force-dynamic'

/**
 * What's On, its own tab: this week at the clubs, and the promoter's own link
 * for each night.
 *
 * Trent, 15 Dec 2026: "is there a better way get teh whats on pages maybe as
 * a seperate tab like the luna vip as a seperate tab?" The week is the one the
 * Luna VIP app's "This week" shows, read from Reservations (src/lib/whats-on.ts).
 *
 * This address used to be the old posts page (Admin > What's On, last posted
 * 4 Aug 2026), drawn in the old look. Those posts are not shown here.
 *
 * Never a dead end: if the week can't be read, each club's own page (the one
 * in its Instagram bio) is still at the bottom.
 */
export default async function WhatsOn({ searchParams }: { searchParams?: { as?: string } }) {
  const { v, view } = await loadView(searchParams)
  const site = process.env.NEXT_PUBLIC_SITE_URL || ''
  const [{ data: venues }, week, shares] = await Promise.all([
    v.db.from('venues').select('name, slug').eq('active', true).order('name'),
    loadThisWeek(),
    loadShares(v.db, v.promoterId),
  ])
  const earned = new Set(shares?.earned)
  const clubs = clubsWithPages((venues ?? []) as { name: string; slug: string }[])
  const shown = week ? promoterWeek(week, clubs, view.today) : null
  const code = view.promoter.code

  return (
    <PromoterShell current="/promoter/whats-on" q={v.q} tier={view.tonight.tier} rateCents={view.earns ? view.tonight.rateCents : 0}
      preview={v.preview ? view.promoter.name : null}>
      <h1 className="sc-head m-0 px-1 text-[30px]">What&apos;s On</h1>
      <p className="sc-muted m-0 px-1 text-[14px] leading-[20px]">
        This week at the clubs. Copy your link for a night and it opens on that club and that night.
      </p>

      {!shown && (
        <Card label="This week">
          <p className="m-0">This week couldn&apos;t be loaded just now. Each club&apos;s own page is below.</p>
        </Card>
      )}

      {shown && shown.featured.length === 0 && shown.nights.length === 0 && (
        <Card label="This week">
          <p className="sc-muted m-0">Nothing listed for the next seven days. Each club&apos;s own page is below.</p>
        </Card>
      )}

      {shown && shown.featured.length > 0 && (
        <Card label="Coming up">
          {/* Trent, 21 Dec 2026: "share artwork and links for events for promo". Each poster with the
              promoter's own link for that night and a caption, ready to post (src/lib/promo.ts). */}
          <p className="sc-muted m-0 mb-1 text-[14px] leading-[20px]">
            Share a poster with your own link for that night. Sign-ups from it go on your list.
            {shares && ` Each event you share earns ${SHARE_POINTS} Luna VIP points, once per club per night.`}
          </p>
          <div className="flex flex-col">
            {shown.featured.map((f, i) => {
              const link = code ? nightLink(site, code, f.club.name, f.date) : f.club.page
              const caption = promoCaption({ title: f.title, club: f.club.name, when: f.when || nightLabel(f.date), link })
              return (
                <div key={`${f.venue}|${f.date}|${f.title}`} className={`py-3 ${i ? 'sc-rule' : ''}`}>
                  <div className="flex items-start gap-3">
                    {f.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.image} alt={`${f.title} poster`} loading="lazy" className="h-[120px] w-[96px] shrink-0 rounded-[10px] object-cover" style={{ background: '#1d1d24' }} />
                    ) : (
                      <div aria-hidden="true" className="flex h-[120px] w-[96px] shrink-0 items-center justify-center rounded-[10px] sc-muted" style={{ background: '#1d1d24' }}>
                        <ScoreIcon name="whatson" size={26} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="sc-lab !text-[11px]">{f.club.name}</div>
                      <div className="mt-0.5 line-clamp-2 text-[16px] font-semibold leading-[20px]">{f.title}</div>
                      {f.subtitle && <div className="sc-muted mt-0.5 truncate text-[13px]">{f.subtitle}</div>}
                      <div className="sc-muted mt-1 text-[13px]">{f.when || nightLabel(f.date)}</div>
                      {f.tag && <span className="sc-pill sc-pill-line mt-1.5">{f.tag}</span>}
                      <a href={f.club.page} target="_blank" rel="noopener noreferrer" className="sc-link mt-1 flex min-h-[32px] items-center gap-1 text-[13px]">
                        Club page<ScoreIcon name="out" size={14} />
                      </a>
                    </div>
                  </div>
                  <PromoActions poster={f.image} title={f.title} club={f.club.name} caption={caption} link={link}
                    earn={shares && !v.preview ? { venue: f.club.key, night: f.date, points: SHARE_POINTS, done: earned.has(shareKey(f.club.key, f.date)) } : null} />
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {shown?.nights.map(n => (
        <Card key={n.date} label={n.date === view.today ? `Tonight · ${nightLabel(n.date)}` : nightLabel(n.date)}>
          <div className="flex flex-col">
            {n.clubs.map((cn, i) => (
              <div key={cn.club.key} className={`flex items-center justify-between gap-3 py-2.5 ${i ? 'sc-rule' : ''}`}>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-medium">{cn.club.name}</div>
                  <div className="sc-muted line-clamp-2 text-[13px]">{cn.titles.join(' · ')}{cn.time ? ` · ${cn.time}` : ''}</div>
                </div>
                {code && <CopyButton text={nightLink(site, code, cn.club.name, n.date)} label="Copy link" className="shrink-0" />}
              </div>
            ))}
          </div>
        </Card>
      ))}

      {clubs.length > 0 && (
        <Card label="Each club's page">
          <p className="sc-muted m-0 mb-2 text-[14px]">
            The same page as the link in the club&apos;s Instagram bio. Sign-ups there don&apos;t go on your list: copy your own link above for that.
          </p>
          {clubs.map((c, i) => (
            <a key={c.key} href={c.page} target="_blank" rel="noopener noreferrer"
              className={`flex min-h-[44px] items-center justify-between gap-3 py-2.5 no-underline ${i ? 'sc-rule' : ''}`}>
              <span className="min-w-0 truncate text-[15px] font-medium">{c.name}</span>
              <span className="sc-link flex shrink-0 items-center gap-1 text-[14px]">Open<ScoreIcon name="out" size={16} /></span>
            </a>
          ))}
        </Card>
      )}
    </PromoterShell>
  )
}
