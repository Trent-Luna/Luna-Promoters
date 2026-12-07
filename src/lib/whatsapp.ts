/**
 * The Luna Group WhatsApp link.
 *
 * Trent chose a Channel (8 Sep 2026) over a group: a channel has no follower
 * cap, hides every follower's number from everyone including us, and carries
 * polls — which is how you get a Saturday headcount without opening the floor
 * to 243 replies. The cost is that nobody can reply and we can never see who
 * followed.
 *
 * Both link shapes are accepted anyway, so switching to a group later is a
 * settings change rather than a deploy:
 *   channel  https://whatsapp.com/channel/<id>
 *   group    https://chat.whatsapp.com/<id>
 *
 * Stored in app_settings so an admin can rotate it without a deploy — both
 * kinds of link get reset periodically, and a stale link is worse than none.
 * Every "Join the WhatsApp" affordance renders nothing when it is unset.
 */

import { createClient, createServiceClient } from '@/lib/supabase/server'
import { isWhatsappInvite } from '@/lib/whatsapp-link'

// Pure, so it lives in whatsapp-link.ts; re-exported for existing callers.
export { isWhatsappInvite }

/** Whether the configured link points at a Channel rather than a group. */
export function isChannelLink(url: string | null | undefined): boolean {
  if (!isWhatsappInvite(url)) return false
  try {
    return new URL((url as string).trim()).hostname.replace(/^www\./, '') === 'whatsapp.com'
  } catch {
    return false
  }
}

/** Returns the configured invite link, or null when unset or malformed. */
export async function getWhatsappInvite(): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('app_settings')
      .select('whatsapp_invite_url')
      .eq('id', 1)
      .maybeSingle()
    const url = data?.whatsapp_invite_url?.trim() ?? null
    return isWhatsappInvite(url) ? url : null
  } catch {
    // A settings read must never take down a promoter's dashboard.
    return null
  }
}

/**
 * A venue's public WhatsApp channel (venues.whatsapp_channel_url, 0044), for
 * the pass page's follow bar. Read with the service role, like the pass's
 * event note, and only this column. Null when unset, malformed or unreadable.
 */
export async function venueChannelFor(slug: string | null | undefined): Promise<string | null> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !slug) return null
  try {
    const { data } = await createServiceClient()
      .from('venues')
      .select('whatsapp_channel_url')
      .eq('slug', slug)
      .maybeSingle()
    const url = data?.whatsapp_channel_url?.trim() ?? null
    return isWhatsappInvite(url) ? url : null
  } catch {
    // The pass must load even if this read fails.
    return null
  }
}
