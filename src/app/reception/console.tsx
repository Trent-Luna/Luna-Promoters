'use client'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { fmtDate, fmtDateTime } from '@/lib/format'
import { Icon } from '@/components/icons'
import { SearchInput } from '@/components/ui'
import { cacheKey, loadCache, saveCache, loadQueue, saveQueue, type QueuedCheckIn } from './offline'
import { nightCutoffLabel, nightListClosed } from '@/lib/guestlist-cutoff'
import { headsIn, namesLine } from '@/lib/party'
import { occasionTag } from '@/lib/crew'
import { doorTokenFrom, doorResult } from '@/lib/offcampus/logic'

interface Venue { id: string; name: string; guestlist_until?: string | null }
interface Row {
  id: string; status: string; qr_token: string
  first_name: string; last_name: string; mobile: string; email: string | null
  promoter_name: string; promoter_code: string
  checked_in_at: string | null; notes: string | null; special_occasion: string | null
  /** Birthday / hens / bucks hosts (migration 0053). */
  honoree_name: string | null; crew_size: number | null
  method: string | null; plus_ones: number; group_id: string | null; source: string | null
  /** Party nights (migration 0051): friends' names, and how many of the group are in when it arrived in parts. */
  party_names: string[] | null; admitted: number | null
  /** The night is a party night (events.party set). Group controls appear only then. */
  is_party: boolean
}
/**
 * `group` is set for a party-night registration bringing friends: the door
 * sees "Admit 4" and can record that only some are here, or later let the
 * rest in on the same QR.
 */
type ScanResult = {
  kind: 'ok' | 'err' | 'warn'; title: string; sub?: string
  group?: { regId: string; party: number; admitted: number; names: string }
} | null

function localToday() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Tell the promoter's phone that their guest is in (the Luna Promoters app).
 * Fired after a check-in has already succeeded and never waited on: whatever
 * happens to it, the door carries on. The server decides whether anybody is
 * told (src/lib/push/door.ts). Check-ins saved offline and synced later are
 * not announced; by then they are not news.
 */
function tellPromoter(registrationId: unknown) {
  if (typeof registrationId !== 'string' || !registrationId) return
  try {
    void fetch('/api/push/checked-in', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId }),
      keepalive: true,
    }).catch(() => {})
  } catch { /* the door never stops for a notification */ }
}

/**
 * The door. Search or scan, one tap to check in, and it keeps working when the
 * basement has no signal: tonight's list is cached on the device, check-ins made
 * offline are queued and sent the moment a connection comes back.
 */
export function ReceptionConsole({ venues, hasTabBar = false, tellPromoters = false }: {
  venues: Venue[]; hasTabBar?: boolean
  /** Notifications are set up (Apple keys in Vercel). Until then the door sends nothing extra. */
  tellPromoters?: boolean
}) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [venueId, setVenueId] = useState(venues[0]?.id ?? '')
  const [date, setDate] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [toast, setToast] = useState<{ kind: 'ok' | 'warn' | 'err'; msg: string } | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanResult, setScanResult] = useState<ScanResult>(null)
  const [loading, setLoading] = useState(false)
  const [online, setOnline] = useState(true)
  const [cachedAt, setCachedAt] = useState<string | null>(null)
  const [queued, setQueued] = useState(0)
  const [pickerOpen, setPickerOpen] = useState(false)
  const flushing = useRef(false)

  // Tonight's guest list cut-off. A night with events.cutoff_at uses that
  // instant; otherwise the venue time. Re-checked every 30 seconds so the
  // door flips to closed on the minute.
  const venue = venues.find(v => v.id === venueId) ?? null
  const [eventCutoff, setEventCutoff] = useState<string | null>(null)
  const untilLabel = nightCutoffLabel(venue?.guestlist_until, eventCutoff)
  const [clock, setClock] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setClock(Date.now()), 30_000); return () => clearInterval(t) }, [])
  const listClosed = !!date && nightListClosed(date, venue?.guestlist_until, eventCutoff, new Date(clock))

  const flash = (kind: 'ok' | 'warn' | 'err', msg: string) => {
    setToast({ kind, msg }); setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => {
    if (!scanResult) return
    // A group gets longer, and buttons: the door may need to say only some are here.
    const t = setTimeout(() => setScanResult(null), scanResult.group ? 7000 : 2400)
    return () => clearTimeout(t)
  }, [scanResult])

  // set "today" on the client to avoid SSR/client timezone hydration mismatch
  useEffect(() => { setDate(localToday()); setOnline(navigator.onLine); setQueued(loadQueue().length) }, [])

  // ---- online / offline awareness ----
  useEffect(() => {
    const up = () => { setOnline(true); flush() }
    const down = () => setOnline(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venueId, date])

  const load = useCallback(async () => {
    if (!venueId || !date) { setRows([]); setEventCutoff(null); return }
    setLoading(true)
    const key = cacheKey(venueId, date)
    // Drop the previous night's cut-off immediately. A cached night keeps its own.
    const cachedNight = loadCache<Row>(key)
    setEventCutoff(cachedNight?.cutoffAt ?? null)
    try {
      const [{ data, error }, evs] = await Promise.all([
        supabase
          .from('guest_registrations')
          .select('id,status,qr_token,special_occasion,honoree_name,crew_size,plus_ones,party_names,group_id,source,guests(first_name,last_name,mobile,email),promoters(full_name,promoter_code),check_ins(checked_in_at,notes,method,admitted),events!inner(event_date,party)')
          .eq('venue_id', venueId).eq('events.event_date', date)
          .order('created_at', { ascending: false }),
        // Same row public.guestlist_cutoff uses: the earliest night with its own cut-off.
        supabase
          .from('events')
          .select('cutoff_at')
          .eq('venue_id', venueId)
          .eq('event_date', date)
          .not('cutoff_at', 'is', null)
          .order('created_at', { ascending: true })
          .limit(1),
      ])
      if (error) throw error
      const cutoffAt = evs.error ? (cachedNight?.cutoffAt ?? null) : (evs.data?.[0]?.cutoff_at ?? null)
      const mapped: Row[] = (data ?? []).map((r: any) => ({
        id: r.id, status: r.status, qr_token: r.qr_token,
        first_name: r.guests?.first_name ?? '', last_name: r.guests?.last_name ?? '',
        mobile: r.guests?.mobile ?? '', email: r.guests?.email ?? null,
        promoter_name: r.promoters?.full_name ?? '', promoter_code: r.promoters?.promoter_code ?? '',
        checked_in_at: r.check_ins?.[0]?.checked_in_at ?? r.check_ins?.checked_in_at ?? null,
        special_occasion: r.special_occasion ?? null,
        honoree_name: r.honoree_name ?? null, crew_size: r.crew_size ?? null,
        notes: r.check_ins?.[0]?.notes ?? null,
        method: r.check_ins?.[0]?.method ?? r.check_ins?.method ?? null,
        plus_ones: r.plus_ones ?? 0, group_id: r.group_id ?? null, source: r.source ?? null,
        party_names: r.party_names ?? null,
        is_party: !!r.events?.party,
        admitted: r.check_ins?.[0]?.admitted ?? r.check_ins?.admitted ?? null,
      }))
      setRows(mapped)
      setEventCutoff(cutoffAt)
      const at = new Date().toISOString()
      saveCache(key, { rows: mapped, at, cutoffAt }); setCachedAt(at); setOnline(true)
    } catch {
      // No signal (or the request failed): fall back to what this device already knows.
      const c = loadCache<Row>(key)
      if (c) { setRows(c.rows); setCachedAt(c.at); setEventCutoff(c.cutoffAt ?? null) }
      setOnline(false)
    } finally { setLoading(false) }
  }, [venueId, date, supabase])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!venueId || !date) return
    const ch = supabase.channel(`door-${venueId}-${date}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'check_ins' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guest_registrations', filter: `venue_id=eq.${venueId}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [venueId, date, supabase, load])

  // ---- offline queue: apply locally now, send later ----
  function applyLocal(id: string, noEntry: boolean) {
    const now = new Date().toISOString()
    setRows(rs => {
      const next = rs.map(r => r.id === id ? { ...r, status: noEntry ? 'no_entry' : 'checked_in', checked_in_at: now, method: 'manual' } : r)
      saveCache(cacheKey(venueId, date), { rows: next, at: cachedAt ?? now, cutoffAt: eventCutoff })
      return next
    })
  }
  function enqueue(item: QueuedCheckIn) {
    const qd = [...loadQueue(), item]; saveQueue(qd); setQueued(qd.length)
  }
  const flush = useCallback(async () => {
    if (flushing.current) return
    const items = loadQueue()
    if (items.length === 0) return
    flushing.current = true
    let remaining = items
    try {
      for (const it of items) {
        const { error } = it.kind === 'token'
          ? await supabase.rpc('door_check_in_by_token', { p_token: it.token, p_no_entry: it.noEntry, p_notes: 'offline sync', p_expected_date: it.date, p_at: it.at })
          : await supabase.rpc('door_check_in', { p_registration: it.registrationId, p_no_entry: it.noEntry, p_notes: 'offline sync', p_at: it.at })
        if (error) break // still no signal — keep the rest for next time
        remaining = remaining.filter(x => x !== it)
      }
    } finally {
      saveQueue(remaining); setQueued(remaining.length); flushing.current = false
      if (remaining.length < items.length) { flash('ok', `Synced ${items.length - remaining.length} offline check-in${items.length - remaining.length === 1 ? '' : 's'}`); load() }
    }
  }, [supabase, load])

  useEffect(() => { if (online) flush() }, [online, flush])

  const stats = useMemo(() => {
    const heads = (r: Row) => 1 + (r.plus_ones || 0)
    const registered = rows.reduce((s, r) => s + heads(r), 0)
    // A group let in in parts counts only the heads inside; the rest stay "waiting".
    const checked = rows.filter(r => r.status === 'checked_in').reduce((s, r) => s + headsIn(r.plus_ones, r.admitted), 0)
    const noEntry = rows.filter(r => r.status === 'no_entry').reduce((s, r) => s + heads(r), 0)
    return { registered, checked, remaining: registered - checked - noEntry, noEntry }
  }, [rows])

  const groupSize = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) if (r.group_id) m.set(r.group_id, (m.get(r.group_id) ?? 0) + 1)
    return m
  }, [rows])

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return rows
    return rows.filter(r =>
      `${r.first_name} ${r.last_name}`.toLowerCase().includes(t) ||
      r.mobile.toLowerCase().includes(t) ||
      (r.email ?? '').toLowerCase().includes(t) ||
      r.promoter_name.toLowerCase().includes(t) ||
      r.promoter_code.toLowerCase().includes(t))
  }, [rows, q])

  const latest = useMemo(() =>
    rows.filter(r => r.checked_in_at).sort((a, b) =>
      (b.checked_in_at || '').localeCompare(a.checked_in_at || '')).slice(0, 6), [rows])

  async function checkIn(r: Row, noEntry = false) {
    if (r.status === 'checked_in' && !noEntry) {
      flash('warn', `${r.first_name} ${r.last_name} is already checked in`); return
    }
    // Strict cut-off. Checked here too so an offline tap is refused on the spot
    // rather than queued and quietly rejected later.
    if (!noEntry && listClosed) {
      flash('err', `Guest list closed at ${untilLabel} — ${r.first_name} is not on the list now`); return
    }
    if (!navigator.onLine) {
      applyLocal(r.id, noEntry)
      enqueue({ kind: 'registration', registrationId: r.id, noEntry, at: new Date().toISOString() })
      flash('warn', `${noEntry ? 'No entry' : 'Checked in'} offline — will sync when signal returns`)
      return
    }
    const { data, error } = await supabase.rpc('door_check_in', {
      p_registration: r.id, p_no_entry: noEntry, p_notes: null,
    })
    if (error) {
      // Network failure mid-request: treat like offline rather than losing the tap.
      applyLocal(r.id, noEntry)
      enqueue({ kind: 'registration', registrationId: r.id, noEntry, at: new Date().toISOString() })
      setOnline(false)
      flash('warn', 'No signal — check-in queued'); return
    }
    if (!data?.ok) {
      if (data?.error === 'already_checked_in') flash('warn', `${r.first_name} already checked in`)
      else if (data?.error === 'guestlist_closed') flash('err', `Guest list closed${untilLabel ? ` at ${untilLabel}` : ''} — ${r.first_name} is not on the list now`)
      else flash('err', 'Could not check in — ' + (data?.error ?? 'error'))
      return
    }
    flash(noEntry ? 'warn' : 'ok', noEntry ? `No entry: ${r.first_name} ${r.last_name}` : `Checked in: ${r.first_name} ${r.last_name} ✓`)
    if (!noEntry && tellPromoters) tellPromoter(r.id)
    load()
  }

  /** How many of a checked-in group are inside. null = all of them. */
  async function setAdmitted(regId: string, admitted: number | null, label?: string) {
    const { data, error } = await supabase.rpc('door_set_admitted', { p_registration: regId, p_admitted: admitted })
    if (error || !data?.ok) { flash('err', 'Could not update the group — ' + (error?.message ?? data?.error ?? 'error')); return false }
    flash('ok', label ?? (data.admitted >= data.party ? `All ${data.party} in ✓` : `${data.admitted} of ${data.party} in`))
    load()
    return true
  }

  const checkInByToken = useCallback(async (token: string) => {
    if (!navigator.onLine) {
      const r = rows.find(x => x.qr_token === token)
      if (!r) { setScanResult({ kind: 'err', title: 'NO SIGNAL', sub: 'Not in the cached list — search by name' }); return }
      if (r.status === 'checked_in') { setScanResult({ kind: 'err', title: 'ALREADY CHECKED IN', sub: `${r.first_name} ${r.last_name}` }); return }
      if (listClosed) { setScanResult({ kind: 'err', title: 'GUEST LIST CLOSED', sub: `Closed at ${untilLabel} · ${r.first_name} ${r.last_name}` }); return }
      applyLocal(r.id, false)
      enqueue({ kind: 'token', token, noEntry: false, date, at: new Date().toISOString() })
      setScanResult({ kind: 'ok', title: 'CHECKED IN', sub: `${r.first_name} ${r.last_name} · offline, will sync` })
      return
    }
    const { data, error } = await supabase.rpc('door_check_in_by_token', {
      p_token: token, p_no_entry: false, p_notes: null, p_expected_date: date,
    })
    if (error) { setScanResult({ kind: 'err', title: 'ERROR', sub: error.message }); return }
    if (!data?.ok) {
      if (data?.error === 'already_checked_in' && data.registration_id && Number(data.admitted) < Number(data.party))
        // Part of this group came in earlier; the rest are here now.
        setScanResult({ kind: 'warn', title: `${data.admitted} OF ${data.party} IN`, sub: data.guest_name || '',
          group: { regId: data.registration_id, party: Number(data.party), admitted: Number(data.admitted), names: namesLine(data.party_names) } })
      else if (data?.error === 'already_checked_in')
        setScanResult({ kind: 'err', title: 'ALREADY CHECKED IN', sub: data.guest_name || '' })
      else if (data?.error === 'wrong_date')
        setScanResult({ kind: 'warn', title: 'WRONG DATE', sub: data.event_date ? `This QR is for ${fmtDate(data.event_date)}` : 'Not for tonight' })
      else if (data?.error === 'guestlist_closed')
        setScanResult({ kind: 'err', title: 'GUEST LIST CLOSED', sub: `${untilLabel ? `Closed at ${untilLabel}` : 'Closed'}${data.guest_name ? ` · ${data.guest_name}` : ''}` })
      else if (data?.error === 'not_found')
        setScanResult({ kind: 'err', title: 'NOT RECOGNISED', sub: 'QR not in this system' })
      else if (data?.error === 'not_authorised')
        setScanResult({ kind: 'err', title: 'WRONG VENUE', sub: 'Guest is for another venue' })
      else setScanResult({ kind: 'err', title: 'CHECK-IN FAILED' })
      load(); return
    }
    if (tellPromoters) tellPromoter(data.registration_id)
    const party = Number(data.party) || 1
    setScanResult(party > 1
      ? { kind: 'ok', title: `ADMIT ${party}`, sub: `${data.guest_name || ''} +${party - 1}`,
          group: { regId: data.registration_id, party, admitted: party, names: namesLine(data.party_names) } }
      : { kind: 'ok', title: 'CHECKED IN', sub: data.guest_name || '' })
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, date, supabase, load, listClosed, untilLabel, tellPromoters])

  // An Off Campus season pass counts an arrival for the student's club. The
  // database decides everything (staff, venue, door window, once a night);
  // there is no offline queue for these, so a scan without signal says so.
  const checkInOffCampus = useCallback(async (token: string) => {
    if (!navigator.onLine) {
      setScanResult({ kind: 'err', title: 'NO SIGNAL', sub: 'Off Campus passes need a connection. Scan again when back online.' }); return
    }
    const { data, error } = await supabase.rpc('offcampus_check_in', { p_token: token, p_device: 'reception' })
    if (error) { setScanResult({ kind: 'err', title: 'NO SIGNAL', sub: 'Couldn’t reach the server. Scan again.' }); return }
    const r = doorResult(data)
    setScanResult({ kind: r.kind, title: `OFF CAMPUS · ${r.title}`, sub: r.sub })
  }, [supabase])

  // A university membership QR (/verify/<token>) goes to the wristband screen —
  // one scanner at the door for every kind of pass.
  const onScan = useCallback((text: string) => {
    const oc = doorTokenFrom(text)
    if (oc) { checkInOffCampus(oc); return }
    const m = text.match(/\/verify\/([A-Za-z0-9_-]+)/)
    if (m) { setScanning(false); router.push(`/verify/${m[1]}`); return }
    const token = (text.split('/g/')[1] || text).split(/[?#]/)[0]
    checkInByToken(token)
  }, [checkInByToken, checkInOffCampus, router])

  const venueName = venues.find(v => v.id === venueId)?.name ?? ''

  return (
    <div className="space-y-4 pb-24 sm:pb-0">
      {/* ---- header: venue / date / offline ---- */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <div className="eyebrow">Door check-in</div>
          <button onClick={() => setPickerOpen(o => !o)} className="flex items-center gap-2 text-xl sm:text-2xl font-extrabold leading-tight text-left">
            <span className="truncate">{venueName || 'Choose a venue'}</span>
            <span className="text-luna-muted font-medium text-base">· {date ? fmtDate(date) : ''}</span>
            <Icon name="chevd" size={16} className="text-luna-muted" />
          </button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {online ? (
            <span className="pill bg-emerald-500/15 text-emerald-400" title={cachedAt ? `List cached ${fmtDateTime(cachedAt)}` : 'Live'}>
              <Icon name="check" size={12} /> {cachedAt ? 'Offline ready' : 'Live'}
            </span>
          ) : (
            <span className="pill bg-amber-500/15 text-amber-400" title="Working from the cached list">
              <Icon name="offline" size={12} /> Offline{queued > 0 ? ` · ${queued} queued` : ''}
            </span>
          )}
          {online && queued > 0 && (
            <button onClick={flush} className="pill bg-luna-gold/15 text-luna-gold">Sync {queued}</button>
          )}
        </div>
      </div>

      {pickerOpen && (
        <div className="card p-4 grid sm:grid-cols-2 gap-3">
          <div>
            <label className="label">Venue</label>
            <select className="input" value={venueId} onChange={e => setVenueId(e.target.value)}>
              {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Date</label>
            <input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        </div>
      )}

      {untilLabel && (
        <div className={`card px-4 py-3 text-sm font-semibold ${listClosed ? 'border-red-500/50 text-red-400' : 'border-luna-gold/40 text-luna-goldsoft'}`}>
          {listClosed
            ? `Guest list closed at ${untilLabel}. No more guest list check-ins tonight.`
            : `Guest list runs until ${untilLabel} sharp.`}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3">
        <div className="stat !p-4"><div className="stat-num !text-2xl">{stats.registered}</div><div className="stat-lbl">Registered</div></div>
        <div className="stat !p-4"><div className="stat-num !text-2xl text-luna-gold">{stats.checked}</div><div className="stat-lbl">Checked in</div></div>
        <div className="stat !p-4"><div className="stat-num !text-2xl">{stats.remaining}</div><div className="stat-lbl">Waiting</div></div>
      </div>

      <div className="flex gap-3 sticky top-16 z-20 bg-luna-bg/95 backdrop-blur py-2 -my-2">
        <SearchInput big className="flex-1" value={q} onChange={setQ} placeholder="Search name, phone, email or promoter…" autoFocus />
        <button className="btn-gold !px-6 text-lg hidden sm:inline-flex" onClick={() => setScanning(true)}><Icon name="qr" size={20} /> Scan QR</button>
      </div>

      {toast && (
        <div className={`door-signal fixed left-1/2 -translate-x-1/2 top-4 z-50 px-5 py-3 rounded-xl font-semibold shadow-glow ${
          toast.kind === 'ok' ? 'bg-emerald-500 text-black' :
          toast.kind === 'warn' ? 'bg-amber-400 text-black' : 'bg-red-500 text-white'}`}>
          {toast.msg}
        </div>
      )}

      {latest.length > 0 && !q && (
        <div className="card p-4">
          <p className="eyebrow mb-2">Latest check-ins</p>
          <div className="flex flex-wrap gap-2">
            {latest.map(r => (
              <span key={r.id} className={`pill ${r.status === 'no_entry' ? 'bg-red-500/10 text-red-400' : 'bg-emerald-500/10 text-emerald-400'}`}>
                {r.first_name} {r.last_name} · {fmtDateTime(r.checked_in_at)}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        {loading && rows.length === 0 && <p className="text-luna-muted text-sm">Loading…</p>}
        {!loading && filtered.length === 0 && <p className="text-luna-muted text-sm py-6 text-center">No guests on the list for this venue &amp; date.</p>}
        {q && <p className="text-xs text-luna-muted">{filtered.length} match{filtered.length === 1 ? '' : 'es'}</p>}
        {filtered.map(r => {
          const party = (r.group_id ? (groupSize.get(r.group_id) ?? 1) - 1 : 0) + (r.plus_ones || 0)
          return (
            <div key={r.id} className={`card p-4 flex flex-col sm:flex-row sm:items-center gap-3 ${r.status === 'checked_in' ? 'border-emerald-500/40' : r.status === 'no_entry' ? 'border-red-500/40' : ''}`}>
              <div className="flex-1 min-w-0">
                <div className="font-bold text-lg truncate flex items-center gap-2">
                  {r.first_name} {r.last_name}
                  {party > 0 && <span className="pill bg-luna-gold/20 text-luna-gold text-[11px]">party of {party + 1}</span>}
                  {r.special_occasion && <span className="pill bg-luna-gold/15 text-luna-gold text-[11px]">{occasionTag(r.special_occasion, r.honoree_name, r.crew_size)}</span>}
                </div>
                {r.is_party && r.party_names && r.party_names.length > 0 && (
                  <div className="text-sm text-luna-goldsoft truncate">With {namesLine(r.party_names)}</div>
                )}
                <div className="text-sm text-luna-muted truncate">
                  {r.mobile} · {r.promoter_name}{r.promoter_code ? ` (${r.promoter_code})` : ''}
                  {r.checked_in_at && <span className="text-emerald-400"> · in {fmtDateTime(r.checked_in_at)}{r.method ? ` (${r.method === 'scan' ? 'scanned' : 'manual'})` : ''}</span>}
                </div>
              </div>
              {r.status === 'checked_in' && r.is_party && r.plus_ones > 0 ? (
                // A party-night group: who is in, and a tap to change it.
                <div className="flex flex-col items-start sm:items-end gap-1.5">
                  <span className={`pill ${headsIn(r.plus_ones, r.admitted) < 1 + r.plus_ones ? 'bg-amber-500/15 text-amber-400' : 'bg-emerald-500/15 text-emerald-400'}`}>
                    {headsIn(r.plus_ones, r.admitted)} of {1 + r.plus_ones} in
                  </span>
                  <div className="flex gap-1" role="group" aria-label="How many of the group are in">
                    {Array.from({ length: 1 + r.plus_ones }, (_, i) => i + 1).map(n => (
                      <button key={n} type="button"
                        className={`w-9 h-9 rounded-lg text-sm font-bold border ${headsIn(r.plus_ones, r.admitted) === n ? 'bg-emerald-500 text-black border-emerald-500' : 'border-white/15 text-luna-muted'}`}
                        onClick={() => setAdmitted(r.id, n >= 1 + r.plus_ones ? null : n)}>{n}</button>
                    ))}
                  </div>
                </div>
              ) : r.status === 'checked_in' ? (
                <span className="pill bg-emerald-500/15 text-emerald-400 self-start sm:self-auto">Checked in ✓</span>
              ) : r.status === 'no_entry' ? (
                <span className="pill bg-red-500/15 text-red-400 self-start sm:self-auto">No entry</span>
              ) : (
                <div className="flex gap-2">
                  <button className="btn-ghost !px-4 !py-2.5 min-h-[44px] !text-red-400" onClick={() => checkIn(r, true)}>No entry</button>
                  <button className="btn-gold !px-5 !py-2.5 min-h-[44px] flex-1 sm:flex-none sm:min-w-[130px]" onClick={() => checkIn(r)}>Check in</button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* phone: scan button pinned above the tab bar */}
      <div className={`sm:hidden fixed inset-x-0 px-4 z-20 ${hasTabBar ? 'bottom-[84px]' : 'bottom-4'}`}>
        <button className="btn-gold btn-lg w-full min-h-[56px] shadow-glow" onClick={() => setScanning(true)}><Icon name="qr" size={22} /> Scan QR</button>
      </div>

      {scanning && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
            <div className="min-w-0">
              <div className="text-white font-semibold text-lg">Scan guest QR</div>
              <div className="text-luna-muted text-sm truncate">{venueName} · {fmtDate(date)}{!online ? ' · offline' : ''}</div>
            </div>
            <button onClick={() => { setScanning(false); setScanResult(null) }}
              className="btn-ghost !py-3 !px-6 text-lg">Close</button>
          </div>

          <div className="flex-1 flex items-center justify-center p-4">
            <QRScanner onScan={onScan} onError={(m) => setScanResult({ kind: 'err', title: 'CAMERA ERROR', sub: m })} />
          </div>
          <p className="text-center text-luna-muted pb-6 text-lg">Guest pass or university membership — point the camera at the code</p>

          {scanResult && (
            <div className={`door-signal fixed inset-0 z-[60] flex flex-col items-center justify-center text-center px-8 ${
              scanResult.kind === 'ok' ? 'bg-emerald-500' : scanResult.kind === 'warn' ? 'bg-amber-500' : 'bg-red-600'}`}>
              <div className="text-white" style={{ fontSize: '7rem', lineHeight: 1 }}>
                {scanResult.kind === 'ok' ? '✓' : scanResult.kind === 'warn' ? '!' : '✕'}
              </div>
              <div className="text-white font-extrabold mt-4" style={{ fontSize: '3rem', lineHeight: 1.05 }}>
                {scanResult.title}
              </div>
              {scanResult.sub && <div className="text-white/90 mt-4 text-2xl font-semibold">{scanResult.sub}</div>}
              {scanResult.group?.names && <div className="text-white/85 mt-2 text-xl">With {scanResult.group.names}</div>}
              {scanResult.group && scanResult.group.admitted < scanResult.group.party ? (
                <div className="mt-8 flex flex-col items-center gap-3">
                  <button type="button" className="rounded-2xl bg-white text-black font-extrabold text-2xl px-8 py-4"
                    onClick={async () => { const g = scanResult.group!; if (await setAdmitted(g.regId, null, `All ${g.party} in ✓`)) setScanResult(null) }}>
                    Admit {scanResult.group.party - scanResult.group.admitted} more
                  </button>
                  <button type="button" className="text-white/80 underline text-lg" onClick={() => setScanResult(null)}>Not yet</button>
                </div>
              ) : scanResult.group ? (
                <div className="mt-8 flex flex-col items-center gap-3">
                  <div className="text-white/80 text-base">Not everyone here yet?</div>
                  <div className="flex gap-2">
                    {Array.from({ length: scanResult.group.party - 1 }, (_, i) => i + 1).map(n => (
                      <button key={n} type="button" className="rounded-xl bg-black/25 text-white font-bold text-xl w-14 h-14"
                        onClick={async () => { const g = scanResult.group!; if (await setAdmitted(g.regId, n, `${n} of ${g.party} in — scan again when the rest arrive`)) setScanResult(null) }}>
                        {n}
                      </button>
                    ))}
                  </div>
                  <button type="button" className="mt-2 rounded-2xl bg-white text-black font-extrabold text-xl px-8 py-3" onClick={() => setScanResult(null)}>All in · next guest</button>
                </div>
              ) : (
                <div className="text-white/70 mt-8 text-base">Ready for the next guest…</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function QRScanner({ onScan, onError }: { onScan: (text: string) => void; onError: (m: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const lastRef = useRef<string>('')
  // Callbacks live in refs so the camera starts once and is not torn down and
  // restarted every time the parent re-renders (each scan result, each reload).
  const onScanRef = useRef(onScan); onScanRef.current = onScan
  const onErrorRef = useRef(onError); onErrorRef.current = onError
  useEffect(() => {
    let scanner: any
    let cancelled = false
    ;(async () => {
      try {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          onErrorRef.current('Camera not available in this browser. Open the site in Safari or Chrome, or use search + manual check-in.')
          return
        }
        const { Html5Qrcode } = await import('html5-qrcode')
        if (cancelled || !ref.current) return
        scanner = new Html5Qrcode(ref.current.id)
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 300 },
          (text: string) => {
            if (text && text !== lastRef.current) {
              lastRef.current = text
              onScanRef.current(text)
              setTimeout(() => { lastRef.current = '' }, 3000)
            }
          }, () => {})
      } catch (e: any) { onErrorRef.current('Camera unavailable — use search + manual check-in.') }
    })()
    return () => { cancelled = true; if (scanner) scanner.stop().catch(() => {}) }
  }, [])
  return (
    <div className="w-full max-w-md">
      <div id="qr-reader" ref={ref} className="w-full rounded-2xl overflow-hidden bg-black" />
    </div>
  )
}
