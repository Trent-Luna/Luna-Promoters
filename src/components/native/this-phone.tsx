'use client'

import { PROMOTER_PUSH_REASON } from '@/lib/push/copy'
import { FaceIdToggle } from './BiometricLock'
import { APP_NAME, InAppOnly } from './NativeApp'
import { PushSetting } from './native-setup'
import { OffersSetting } from './offers-setting'

/**
 * The Account page's "This phone" section: the notifications line (promoters
 * only) and the Face ID switch. Shown inside the iPhone app; in a browser
 * there is nothing to switch, so it says nothing.
 *
 * `offers` is a promoter's own answer to Offers from Luna (offers-setting.tsx);
 * left out for staff, and until the offers tables are there.
 */
export function ThisPhone({ push, offers }: { push: boolean; offers?: { on: boolean } | null }) {
  return (
    <InAppOnly>
      <section aria-label="This phone" className="flex flex-col gap-3">
        <h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.12em] text-[#a6a6b0]">This phone</h2>
        {push && <PushSetting appName={APP_NAME} reason={PROMOTER_PUSH_REASON} />}
        {push && offers && <OffersSetting on={offers.on} />}
        <FaceIdToggle appName={APP_NAME} />
      </section>
    </InAppOnly>
  )
}
