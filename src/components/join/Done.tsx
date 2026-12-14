import Link from 'next/link'
import { JoinWhatsApp } from '@/components/JoinWhatsApp'
import {
  applyPath, dealTiles, payLine, showsDeal, withPreview, type JoinDeal, type JoinRole,
} from '@/lib/join'
import { DealTiles, JoinFrame, JoinTop, Steps, TickBadge } from './chrome'

/** After the form is sent: "Application received", or "You're in" when it was approved on the spot. */
export function JoinDone({
  deal, role, approved, previewing, whatsappInvite,
}: {
  deal: JoinDeal; role: JoinRole; approved: boolean; previewing: boolean; whatsappInvite: string | null
}) {
  const login = withPreview('/login', previewing)
  const paid = showsDeal(deal, role)
  const staff = role === 'staff'

  return (
    <JoinFrame>
      <JoinTop label="Sign in" href={login} />
      <main className="mx-auto w-full max-w-[460px] flex-1 px-5 pb-8 pt-8">
        <TickBadge filled={approved} />
        {approved ? (
          <>
            <h1 className="sc-head mt-5 text-[44px] leading-[44px]" style={{ letterSpacing: '0.02em' }}>
              You&apos;re <span className="sc-lime">in</span>
            </h1>
            <p className="sc-muted mt-3 text-[15px] leading-[22px]">
              {staff
                ? 'Welcome to Luna Group. Create your login with the email you signed up with.'
                : 'Welcome to the Luna Group promoter team. Create your login with the email you applied with to get your link and QR code.'}
            </p>
            <Link href={withPreview('/login?mode=signup', previewing)} className="sc-btn mt-5 h-[52px] w-full text-[16px]">Create my login</Link>
            {paid && (
              <section aria-label="What you earn" className="sc-card mt-5">
                <div className="sc-lab mb-3">What you earn</div>
                <DealTiles tiles={dealTiles(deal)} size="small" />
                <p className="sc-muted mt-2.5 text-[14px] leading-5">Paid every Monday. {payLine(deal)}</p>
              </section>
            )}
            {whatsappInvite && (
              <section aria-label="Promoter channel" className="sc-card mt-3">
                <div className="text-[15px] font-semibold leading-[22px]">Then follow the promoter channel</div>
                <p className="sc-muted mb-3 mt-1 text-[14px] leading-5">
                  Guest list cut-offs, table drops and which rooms need numbers go out there first. Your number stays private.
                </p>
                <JoinWhatsApp href={whatsappInvite} label="Follow on WhatsApp" full />
              </section>
            )}
          </>
        ) : (
          <>
            <h1 className="sc-head mt-5 text-[44px] leading-[44px]" style={{ letterSpacing: '0.02em' }}>
              {staff ? <>Sign-up<br />received</> : <>Application<br />received</>}
            </h1>
            <p className="sc-muted mt-3 text-[15px] leading-[22px]">
              {staff ? 'Thanks for signing up. Your details are ' : 'Thanks for applying to promote for Luna Group. Your application is '}
              <span className="font-semibold" style={{ color: '#f4f4f0' }}>with our team now</span>.
            </p>
            <div className="mt-5">
              <Steps label="What happens next" steps={[
                { title: staff ? 'We read your sign-up' : 'We read your application', body: 'A person at Luna Group reads it.' },
                { title: 'You get an email', body: "It tells you when you're approved." },
                { title: 'Create your login', body: `With the email you ${staff ? 'signed up' : 'applied'} with.` },
              ]} />
            </div>
            <Link href={withPreview(applyPath(role), previewing)} className="sc-btn sc-btn-line mt-5 w-full">Back to the start</Link>
          </>
        )}
      </main>
    </JoinFrame>
  )
}
