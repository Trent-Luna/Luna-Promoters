'use client'

import { PROMOTER_PUSH_REASON } from '@/lib/push/copy'
import { FaceIdToggle } from './BiometricLock'
import { APP_NAME, InAppOnly } from './NativeApp'
import { PushSetting } from './native-setup'

/**
 * The Account page's "This phone" section: the notifications line (promoters
 * only) and the Face ID switch. Shown inside the iPhone app; in a browser
 * there is nothing to switch, so it says nothing.
 */
export function ThisPhone({ push }: { push: boolean }) {
  return (
    <InAppOnly>
      <section aria-label="This phone" className="flex flex-col gap-3">
        <h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.12em] text-[#a6a6b0]">This phone</h2>
        {push && <PushSetting appName={APP_NAME} reason={PROMOTER_PUSH_REASON} />}
        <FaceIdToggle appName={APP_NAME} />
      </section>
    </InAppOnly>
  )
}
