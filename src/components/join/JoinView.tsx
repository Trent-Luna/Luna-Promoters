'use client'
import { useState } from 'react'
import Link from 'next/link'
import { PromoterSignupForm } from '@/app/signup-form'
import {
  dealTiles, joinCopy, joinRole, minCashLine, payLine, showsDeal, withPreview, type JoinDeal,
} from '@/lib/join'
import { DealTiles, JoinFrame, JoinTop, Steps } from './chrome'

const PROMOTER_STEPS = [
  { title: 'Apply', body: "We read every application and email you when you're approved." },
  { title: 'Share your link', body: 'Friends put themselves on your guest list in a few taps.' },
  { title: 'Watch them walk in', body: 'Your phone counts each one at the door, live.' },
]
const STAFF_STEPS = [
  { title: 'Sign up', body: "We read every one and email you when you're approved." },
  { title: 'Create your login', body: 'With the email you signed up with.' },
]

/**
 * The sign-up page in the green and black look. A client component only
 * because the Promoter | DJ | Staff choice decides whether the pay pitch is
 * on the page: staff sign up through the same form and are not paid per guest.
 */
export function JoinView({
  deal, refCode = '', initialCategory = 'promoter', lockCategory = false, previewing = false, hubLink = false,
}: {
  deal: JoinDeal; refCode?: string; initialCategory?: string; lockCategory?: boolean
  previewing?: boolean
  /** Show the way back to the memberships picker (the pages reached from it). */
  hubLink?: boolean
}) {
  const [category, setCategory] = useState(initialCategory)
  const role = joinRole(category)
  const copy = joinCopy(deal, role)
  const paid = showsDeal(deal, role)
  const small = minCashLine(deal)
  const login = withPreview('/login', previewing)

  return (
    <JoinFrame>
      <JoinTop label="Sign in" href={login} wide />
      <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-8 pt-1 lg:grid lg:grid-cols-[minmax(0,1fr)_480px] lg:items-start lg:gap-16 lg:px-8 lg:pb-14 lg:pt-12">
        <div className="lg:max-w-[560px]">
          <span className="sc-join-pill">
            {role === 'promoter' && <span className="sc-live-dot" />}{copy.pill}
          </span>
          <h1 className="sc-head mt-3 text-[42px] leading-[44px] lg:mt-[18px] lg:text-[66px] lg:leading-[68px]" style={{ letterSpacing: '0.01em' }}>
            {copy.title[0]}<br /><span className="sc-lime">{copy.title[1]}</span>
          </h1>
          <p className="sc-muted mt-2.5 text-[15px] leading-[22px] lg:mt-4 lg:text-[18px] lg:leading-7">{copy.sub}</p>

          {paid && (
            <div className="mt-3.5 lg:mt-6">
              <DealTiles tiles={dealTiles(deal)} size="hero" />
              <div className="mt-2 rounded-2xl px-3.5 py-3 text-[14px] leading-5 lg:mt-2.5 lg:px-[18px]"
                style={{ border: '1px solid var(--sc-line)' }}>
                <strong className="font-semibold">Paid every Monday.</strong>{' '}
                <span className="sc-muted">{payLine(deal)}</span>
                {small && <span className="sc-muted mt-1 block text-[13px] leading-[18px]">{small}</span>}
              </div>
            </div>
          )}

          <div className="mt-4 lg:mt-6">
            <Steps label="How it works" steps={role === 'staff' ? STAFF_STEPS : PROMOTER_STEPS} />
          </div>
        </div>

        <section aria-labelledby="join-form-title" className="sc-card mt-4 lg:mt-0 lg:p-7">
          <h2 id="join-form-title" className="sc-head text-[28px] leading-7" style={{ letterSpacing: '0.02em' }}>{copy.formTitle}</h2>
          <p className="sc-muted mb-4 mt-1 text-[14px] leading-5">{copy.formNote}</p>
          <PromoterSignupForm look="score" refCode={refCode} initialCategory={initialCategory}
            lockCategory={lockCategory} onCategory={setCategory} previewing={previewing} />
        </section>
      </main>

      <footer className="mx-auto w-full max-w-[1120px] px-4 pb-8 text-center text-[13px] leading-[18px] lg:flex lg:items-center lg:justify-between lg:px-8 lg:text-left"
        style={{ color: '#a6a6b0' }}>
        <div className="lg:flex lg:gap-5">
          <p>Already approved? <Link href={login} className="sc-link font-semibold">Sign in</Link></p>
          {hubLink && <p className="mt-2 lg:mt-0"><Link href="/memberships" className="sc-link font-semibold">All Luna Group memberships</Link></p>}
        </div>
        <p className="mt-2 lg:mt-0">Luna Group Hospitality. You must be 18 or over to apply.</p>
      </footer>
    </JoinFrame>
  )
}
