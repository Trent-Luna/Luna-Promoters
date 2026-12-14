/**
 * The words in the Luna Promoters app's notifications. Pure, so they are
 * tested (copy.test.ts) without a phone.
 *
 * A promoter is told when one of their guests is scanned in at the door. The
 * name is the short one the app already shows them ("Jess M."), never a full
 * surname, because a notification sits on a lock screen.
 */
import { HELD_WORD, type HeldReason } from '@/lib/pay/logic'

/** What notifications are for, in one line, wherever the phone is asked to allow them. */
export const PROMOTER_PUSH_REASON = 'When one of your guests is scanned in at the door.'

export interface PushAlert {
  title: string
  body: string
  /** Where pressing it lands. */
  url: string
  /** Notifications sharing a thread stack together on the lock screen. */
  threadId?: string
}

export interface CheckedIn {
  guestName: string
  venueName: string
  /** The night the guest is on the list for (the event's date). */
  night: string
  /** People the door let in on this pass: more than 1 only on a party night. */
  people: number
  /** People of this promoter's in tonight, this pass included. */
  inTonight: number
  /**
   * Set only while promoter pay is live: whether this pass counts toward pay,
   * how many people count tonight, and why not when it does not.
   */
  pay?: { counted: boolean; countedTonight: number; reason?: HeldReason }
}

export function checkedInAlert(c: CheckedIn): PushAlert {
  const others = Math.max(0, Math.round(c.people) - 1)
  const who = others > 0 ? `${c.guestName} +${others}` : c.guestName
  const verb = others > 0 ? 'are' : 'is'
  const title = c.venueName ? `${who} ${verb} in at ${c.venueName}` : `${who} ${verb} in`

  let body: string
  if (c.pay) {
    body = c.pay.counted
      ? `${c.pay.countedTonight} counted tonight.`
      : `Not counted for pay: ${HELD_WORD[c.pay.reason ?? 'gap']}.`
  } else {
    const n = Math.max(1, Math.round(c.inTonight))
    body = n === 1
      ? 'Your first guest through the door tonight.'
      : `${n} of your guests are through the door tonight.`
  }
  return { title, body, url: '/promoter', threadId: `door-${c.night}` }
}
