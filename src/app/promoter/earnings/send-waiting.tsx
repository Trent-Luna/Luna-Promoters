'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

/** Points for sharing that haven't reached the Luna VIP app yet: tried again, once, when Earnings opens. */
export function SendWaiting() {
  const router = useRouter()
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    fetch('/api/promoter/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => { if (j?.sent > 0) router.refresh() })
      .catch(() => {})
  }, [router])
  return null
}
