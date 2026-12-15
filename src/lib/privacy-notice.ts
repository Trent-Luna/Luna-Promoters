// Content of the Luna Promoters privacy page (src/app/privacy/page.tsx).
/**
 * The privacy notice for Luna Promoters, the promoter app and its website.
 *
 * Why it exists: Apple (guideline 5.1.1(i)) wants an app's privacy policy to
 * say what the app collects and why, linked from the App Store listing and
 * from inside the app. The group policy at lunagroup.com.au/privacy is about
 * guests and says nothing about promoters' bank details or ABN, which this
 * app collects. This page is the App Store listing's privacy URL.
 *
 * Every line here is checked against the code (privacy.test.ts): what the
 * sign-up form asks, what "Getting paid" stores and how, what Delete my
 * account removes and keeps. If one of those changes, change this page in
 * the same PR, and change the date.
 */
export const PRIVACY_UPDATED = '15 December 2026'

export const PRIVACY_SECTIONS: { h: string; p: string[] }[] = [
  { h: 'Who we are', p: [
    'Luna Promoters is the app and website Luna Group Hospitality ("Luna", "we") uses to run its promoter program at our venues. This notice covers the details of promoters, DJs and staff who apply and sign in. Guests who join a list through a promoter’s link are covered by our guest list terms.',
  ] },
  { h: 'What we collect', p: [
    'When you apply: your full name, mobile number, email address, date of birth, suburb, the Instagram, TikTok and Facebook profiles you choose to give, a referral code if you have one, what you are signing up as (promoter, DJ or staff), whether you agreed to be contacted about promoter opportunities, and the internet (IP) address the application came from.',
    'Your sign-in: your email address and password. The password is stored only in scrambled (hashed) form by our sign-in provider; nobody at Luna can read it.',
    'Getting paid: the name on your bank account, your BSB and account number, and your ABN or that you do not have one. The BSB and account number are encrypted before they are saved, and only the last three digits are ever shown, to you or to us.',
    'Your activity: your promoter code and link, the guests who sign up through it and whether they came, booths, your tier, leaderboard place and what you have earned and been paid.',
    'Your phone: if you turn on notifications in the iPhone app, a notification token from Apple so we can send them. If you turn on Face ID, it is handled by your iPhone alone; we never receive your face or fingerprint.',
    'We do not use advertising or analytics trackers in the app, and we do not track you across other companies’ apps or websites.',
  ] },
  { h: 'How we use it', p: [
    'To review your application, run your account and your guest lists, check guests in at the door, work out your tier and earnings, and pay you.',
    'To contact you about your account, your nights and your pay, and, if you agreed when you applied, about promoter opportunities.',
    'If you switch on Offers from Luna in the iPhone app, to send offers and incentives to your phone as notifications. They stay off unless you switch them on, and you can switch them off again under Account.',
    'To stop duplicate or fake sign-ups, keep the app secure, and keep the records the law requires for payments.',
  ] },
  { h: 'Who sees it', p: [
    'Luna staff who run the promoter program and our venues. Your guests do not see your contact or bank details.',
    'The companies that host the app and its data and send its emails and notifications for us, only so they can do that work. Your details are stored in Sydney, Australia.',
    'Whoever we pay you through, and our accountants, so you get paid. Anyone the law requires us to tell.',
    'We never sell your information.',
  ] },
  { h: 'Deleting your account', p: [
    'In the iPhone app, go to Account and choose Delete my account. Your login, name, email, mobile, date of birth, socials, suburb, sign-up address, bank details and ABN are removed, and your promoter link stops working.',
    'The nights you ran, the guests who came and past payouts are kept with your name taken off, because the venue’s door and payment records depend on them. If a cash payout to you is approved but not yet paid, your bank details are kept until it is paid and removed straight after.',
    'You can also email privacy@lunagroup.com.au and we will remove your account for you.',
  ] },
  { h: 'Seeing or correcting your details', p: [
    'Your details are shown in the app. To ask for a copy of what we hold or to correct something, email privacy@lunagroup.com.au.',
  ] },
  { h: 'Questions and complaints', p: [
    'Email privacy@lunagroup.com.au. We handle personal information under the Australian Privacy Act 1988. If you are not happy with our answer, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.',
  ] },
  { h: 'Changes', p: [
    'If we change how we handle your details, we will update this page and the date at the top.',
  ] },
]
