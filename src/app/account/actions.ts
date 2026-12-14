'use server'

import { randomBytes } from 'node:crypto'
import { redirect } from 'next/navigation'
import { createClient as createSb } from '@supabase/supabase-js'
import { getSession, hasRole } from '@/lib/auth'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { deletePromoterAccount, deletionReady, type LoginCloser } from '@/lib/account-deletion'

export interface DeleteState { error: string }

/**
 * Delete my account (src/lib/account-deletion.ts says what that means).
 *
 * WHO. Only a promoter, only their own account: the ids come from the
 * session, never from the form. Staff logins (admin, venue manager, door)
 * are not deleted from here, because the venue depends on them.
 *
 * THE PASSWORD IS ASKED FOR AGAIN, so a phone left unlocked on a bar cannot
 * delete somebody's account. It is checked by signing in on a throwaway
 * client that keeps nothing.
 */
export async function deleteMyAccount(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!s.promoterId || !hasRole(s, 'promoter')) return { error: "This login doesn't have a promoter account to delete." }
  if (hasRole(s, 'admin', 'venue_manager', 'reception')) {
    return { error: 'Staff logins are removed by Luna Group, not from here. Ask your manager.' }
  }

  const db = createServiceClient()
  if (!(await deletionReady(db))) return { error: "Deleting an account isn't switched on yet. Email privacy@lunagroup.com.au and we'll remove it for you." }

  const password = String(formData.get('password') || '')
  if (!password) return { error: 'Enter your password to delete your account.' }
  const check = createSb(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { error: wrong } = await check.auth.signInWithPassword({ email: s.email, password })
  if (wrong) return { error: "That password isn't right. Nothing was deleted." }
  await check.auth.signOut().catch(() => {})

  const login: LoginCloser = {
    async remove(userId) {
      try { return !(await db.auth.admin.deleteUser(userId)).error } catch { return false }
    },
    async empty(userId, placeholderEmail) {
      try {
        const { error } = await db.auth.admin.updateUserById(userId, {
          email: placeholderEmail,
          email_confirm: true,
          // A password nobody has ever seen, and a ban that outlasts everyone.
          password: randomBytes(36).toString('base64url'),
          user_metadata: { full_name: null },
          ban_duration: '876000h',
        })
        if (error) return false
        // The app's own copy of the login, and what lets it in anywhere.
        await db.from('users').update({ email: placeholderEmail, full_name: null, phone: null }).eq('id', userId)
        await db.from('roles').delete().eq('user_id', userId)
        return true
      } catch {
        return false
      }
    },
  }

  const result = await deletePromoterAccount(db, login, { promoterId: s.promoterId, userId: s.userId })

  if (!result.ok && (result.reason === 'details_failed' || result.reason === 'not_found' || result.reason === 'house')) {
    return { error: "Your account couldn't be deleted just now. Nothing was changed. Try again, or email privacy@lunagroup.com.au." }
  }
  // From here the details are gone. End this session whatever happened to the login.
  try { await (await createClient()).auth.signOut() } catch { /* the login is gone or banned */ }
  redirect(result.ok || result.reason === 'already' ? '/account/deleted' : '/account/deleted?login=left')
}
