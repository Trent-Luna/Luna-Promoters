import { Barlow, Barlow_Condensed } from 'next/font/google'

// The promoter app's "Scoreboard" look (Trent, 13 Dec 2026: "a fresh look"):
// condensed numerals for the counts and the money, Barlow for everything else.
export const scoreDisplay = Barlow_Condensed({
  subsets: ['latin'], weight: ['500', '600', '700'], display: 'swap', variable: '--font-score-display',
})
export const scoreBody = Barlow({
  subsets: ['latin'], weight: ['400', '500', '600'], display: 'swap', variable: '--font-score-body',
})
