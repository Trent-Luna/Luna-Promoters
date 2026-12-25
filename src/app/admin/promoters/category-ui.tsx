'use client'
import { useState, useTransition } from 'react'
import { setPromoterCategory } from '../actions'

const LABEL: Record<string, string> = { promoter: 'Promoter', dj: 'DJ', staff: 'Staff', close_friend: 'Close Friend' }

export function CategorySelect({ id, value }: { id: string; value: 'promoter' | 'dj' | 'staff' | 'close_friend' | 'concierge' }) {
  const [cat, setCat] = useState(value)
  const [pending, start] = useTransition()
  // A Luna Concierge (migration 0068) is labelled, not switchable: moving one
  // into another category would leave their concierge profile behind.
  if (value === 'concierge') {
    return <span className="pill bg-amber-500/15 text-amber-300 text-xs" title="Luna Concierge: manage in Admin > Members > Concierge">Concierge</span>
  }
  return (
    <select value={cat} disabled={pending}
      onChange={e => { const v = e.target.value as any; setCat(v); start(() => setPromoterCategory(id, v).catch(() => setCat(value))) }}
      className="bg-luna-surface border border-luna-border rounded-lg text-xs px-2 py-1 text-luna-text">
      {(['promoter', 'dj', 'staff', 'close_friend'] as const).map(c => <option key={c} value={c}>{LABEL[c]}</option>)}
    </select>
  )
}
