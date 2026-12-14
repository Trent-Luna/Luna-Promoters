'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { PROMOTER_PUSH_REASON } from '@/lib/push/copy'
import { BiometricLock } from './BiometricLock'
import { NativeSetupPrompt } from './native-setup'
import { PushRegister } from './push-register'

export const APP_NAME = 'Luna Promoters'

/**
 * Everything the Luna Promoters iPhone app adds to a signed-in screen: the
 * Face ID lock, handing this phone's notification address to the server, and
 * the one-time "Set up this phone" sheet.
 *
 * IN A BROWSER THIS RENDERS NOTHING AND DOES NOTHING. Each piece looks for
 * the app's bridge (window.Capacitor) and stops when it is not there, so the
 * website is exactly as it was.
 *
 * `push` is true on a promoter's own screens: notifications are about their
 * guests being scanned in, so door staff and admins are offered the lock
 * only.
 */
export function NativeApp({ push = false }: { push?: boolean }) {
  return (
    <>
      <BiometricLock appName={APP_NAME} />
      {push && <PushRegister />}
      <NativeSetupPrompt appName={APP_NAME} push={push ? PROMOTER_PUSH_REASON : null} where="under This phone" />
    </>
  )
}

function inApp(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
  return cap?.isNativePlatform?.() === true
}

/**
 * A link to the Account page. For staff it shows inside the app only, where
 * the page holds this phone's switches, and the website is unchanged. For a
 * promoter it always shows (`always`), on the website too: Account is where
 * they delete their account.
 */
export function PhoneSettingsLink({ className = '', always = false, label }: { className?: string; always?: boolean; label?: string }) {
  const [app, setApp] = useState(false)
  useEffect(() => { setApp(inApp()) }, [])
  if (!always && !app) return null
  return <Link href="/account" className={className}>{label ?? (always ? 'Account' : 'This phone')}</Link>
}

/** Children only inside the app, for the Account page's "This phone" section. */
export function InAppOnly({ children, otherwise = null }: { children: React.ReactNode; otherwise?: React.ReactNode }) {
  const [state, setState] = useState<'unknown' | 'app' | 'web'>('unknown')
  useEffect(() => { setState(inApp() ? 'app' : 'web') }, [])
  if (state === 'unknown') return null
  return <>{state === 'app' ? children : otherwise}</>
}
