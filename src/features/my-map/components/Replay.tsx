'use client'
// My MAP timeline replay: where every carrier and shipment was over the last hours or days.
import type { MapData, Ship, Carrier } from '../lib/mapLib'
import { font, lang } from '../lib/mapLib'

/** What fn_my_map_replay returns: per carrier [lat, lon, heading, state, leg, progress] and per sample shipment [status, place] at each step. */
export type ReplayData = {
  from: string
  to: string
  step_min: number
  steps: number
  carriers: Record<string, ([number, number, number | null, string | null, string | null, number | null] | null)[]>
  ships: Record<string, [string, string | null][]>
  places: Record<string, [number, number, string, string]>
}

/** The live data turned back to time t (ms): carriers moved, shipment states and places set as they were then. */
export function snapshotAt(live: MapData, rp: ReplayData, t: number): MapData {
  const t0 = Date.parse(rp.from),
    step = rp.step_min * 60000
  const x = Math.max(0, Math.min(rp.steps - 1, (t - t0) / step))
  const i0 = Math.floor(x),
    i1 = Math.min(rp.steps - 1, i0 + 1),
    g = x - i0
  const carriers: Carrier[] = live.carriers.map(c => {
    const pts = rp.carriers[c.key]
    const a = pts && pts[i0],
      b = pts && pts[i1]
    if (!a) return c
    let lat = a[0],
      lon = a[1],
      prog = a[5]
    if (b && b[3] === a[3] && b[4] === a[4]) {
      let bl = b[1]
      if (bl - lon > 180) bl -= 360
      if (lon - bl > 180) bl += 360
      lat = a[0] + (b[0] - a[0]) * g
      lon = lon + (bl - lon) * g
      if (a[5] != null && b[5] != null) prog = a[5] + (b[5] - a[5]) * g
    }
    if (lon > 180) lon -= 360
    if (lon < -180) lon += 360
    const st = a[3] || c.state
    // the replay may show the other leg of the round trip: then origin and destination swap
    const swap = a[4] != null && c.leg != null && a[4] !== c.leg
    return {
      ...c,
      lat,
      lon,
      heading: a[2] ?? c.heading,
      state: st,
      leg: a[4] ?? c.leg,
      progress: st === 'UNDERWAY' ? prog : null,
      position_at: new Date(t).toISOString(),
      nav: st === 'UNDERWAY' ? 'Under way' : 'Moored',
      speed_kmh: st === 'UNDERWAY' ? c.speed_kmh : 0,
      from_code: swap ? c.to_code : c.from_code,
      to_code: swap ? c.from_code : c.to_code,
      from: swap ? c.to : c.from,
      to: swap ? c.from : c.to,
    }
  })
  const byKey: Record<string, Carrier> = {}
  carriers.forEach(c => {
    byKey[c.key] = c
  })
  const shipments: Ship[] = live.shipments.map(s => {
    const h = rp.ships[s.id]
    const e = h && h[Math.round(x)]
    if (!e) return s
    const [status, place] = e
    if (status === s.status && place === s.place_code) return s
    if (status === 'IN_TRANSIT') {
      const c = s.carrier_key ? byKey[s.carrier_key] : null
      return {
        ...s,
        status,
        place_code: null,
        place: null,
        place_kind: null,
        lat: c ? c.lat : s.lat,
        lon: c ? c.lon : s.lon,
        cx: s.cx && { ...s.cx, hold: false },
      }
    }
    const p = place ? rp.places[place] : null
    return {
      ...s,
      status,
      place_code: place,
      place: p ? p[2] : s.place,
      place_kind: p ? p[3] : s.place_kind,
      lat: p ? p[0] : s.lat,
      lon: p ? p[1] : s.lon,
      cx: s.cx && { ...s.cx, hold: status === s.status ? s.cx.hold : false },
    }
  })
  // carriers in transit carry their shipments to where they were
  const carried = shipments.map(s => {
    const c = s.status === 'IN_TRANSIT' && s.carrier_key ? byKey[s.carrier_key] : null
    return c ? { ...s, lat: c.lat, lon: c.lon } : s // a new record: the live one keeps its own place
  })
  return { ...live, now: new Date(t).toISOString(), carriers, shipments: carried }
}

/** Track actually travelled by a carrier from the start of the replay up to time t. */
export function trackUntil(rp: ReplayData, key: string, t: number) {
  const pts = rp.carriers[key]
  if (!pts) return null
  const t0 = Date.parse(rp.from),
    step = rp.step_min * 60000
  const n = Math.max(0, Math.min(rp.steps - 1, Math.floor((t - t0) / step)))
  const out: { lat: number; lon: number; f: number | null }[] = []
  for (let i = 0; i <= n; i++) {
    const p = pts[i]
    if (p && p[3] === 'UNDERWAY')
      out.push({ lat: p[0], lon: p[1], f: p[5] != null ? (p[4] === 'B' ? 1 - p[5] : p[5]) : null })
  }
  return out
}

const REPLAY_RANGES: [number, string][] = [
  [24, '24 h'],
  [72, '3 days'],
  [168, '7 days'],
]
const REPLAY_SPEEDS: [number, string][] = [
  [1, '1 h/s'],
  [4, '4 h/s'],
  [12, '12 h/s'],
]

export function ReplayBar({
  rp,
  t,
  playing,
  hours,
  speed,
  loading,
  err,
  narrow,
  pad,
  onT,
  onPlay,
  onHours,
  onSpeed,
  onClose,
}: {
  rp: ReplayData | null
  t: number
  playing: boolean
  hours: number
  speed: number
  loading: boolean
  err: string
  narrow: boolean
  pad?: { start: number; end: number }
  onT: (t: number) => void
  onPlay: (p: boolean) => void
  onHours: (h: number) => void
  onSpeed: (s: number) => void
  onClose: () => void
}) {
  const t0 = rp ? Date.parse(rp.from) : 0,
    t1 = rp ? Date.parse(rp.to) : 0
  const when = rp
    ? new Date(t).toLocaleString(lang(), {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : ''
  // day ticks on the slider
  const ticks: number[] = []
  if (rp) {
    const d = new Date(t0)
    d.setHours(24, 0, 0, 0)
    for (let x = d.getTime(); x < t1; x += 86400e3) ticks.push((x - t0) / Math.max(1, t1 - t0))
  }
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1002,
        insetInlineStart: narrow ? 8 : (pad?.start || 0) + 12,
        insetInlineEnd: narrow ? 8 : (pad?.end || 0) + 12,
        bottom: narrow ? 8 : 14,
        maxWidth: narrow ? undefined : 760,
        marginInline: 'auto',
        background: 'rgba(15,23,42,.94)',
        color: '#E2E8F0',
        borderRadius: 12,
        padding: '9px 12px 10px',
        boxShadow: '0 8px 30px rgba(0,0,0,.4)',
        fontFamily: font,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', color: '#FACC15' }}>REPLAY</span>
        <b translate="no" style={{ fontSize: 13 }}>
          {loading ? '' : when}
        </b>
        {loading && <span style={{ fontSize: 12, color: '#94A3B8' }}>Loading the history…</span>}
        {err && <span style={{ fontSize: 12, color: '#FCA5A5' }}>{err}</span>}
        <span style={{ flex: 1 }} />
        <select
          value={hours}
          onChange={e => onHours(+e.target.value)}
          aria-label="Period"
          style={{
            background: '#1E293B',
            color: '#E2E8F0',
            border: '1px solid #334155',
            borderRadius: 6,
            padding: '4px 6px',
            fontFamily: font,
            fontSize: 11,
          }}
        >
          {REPLAY_RANGES.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          value={speed}
          onChange={e => onSpeed(+e.target.value)}
          aria-label="Speed"
          style={{
            background: '#1E293B',
            color: '#E2E8F0',
            border: '1px solid #334155',
            borderRadius: 6,
            padding: '4px 6px',
            fontFamily: font,
            fontSize: 11,
          }}
        >
          {REPLAY_SPEEDS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onClose}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            border: 'none',
            borderRadius: 6,
            padding: '4px 9px',
            cursor: 'pointer',
            background: '#22C55E',
            color: '#06280F',
            fontFamily: font,
            fontSize: 11,
            fontWeight: 800,
          }}
        >
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#06280F' }} />
          <span>Back to live</span>
        </button>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          disabled={!rp}
          onClick={() => onPlay(!playing)}
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause' : 'Play'}
          style={{
            width: 34,
            height: 34,
            borderRadius: '50%',
            border: 'none',
            cursor: rp ? 'pointer' : 'default',
            background: '#FACC15',
            color: '#0F172A',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
            {playing ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4l13 8-13 8z" />}
          </svg>
        </button>
        <div style={{ position: 'relative', flex: 1, height: 26, display: 'flex', alignItems: 'center' }}>
          {ticks.map((f, i) => (
            <span
              key={i}
              style={{ position: 'absolute', left: `${f * 100}%`, top: 2, bottom: 2, width: 1, background: '#475569' }}
            />
          ))}
          <input
            type="range"
            dir="ltr"
            min={t0}
            max={t1}
            step={60000}
            value={rp ? Math.round(t) : 0}
            disabled={!rp}
            onChange={e => {
              onPlay(false)
              onT(+e.target.value)
            }}
            aria-label="Time"
            style={{ width: '100%', accentColor: '#FACC15', position: 'relative' }}
          />
        </div>
      </div>
      {!narrow && (
        <div style={{ display: 'flex', gap: 14, marginTop: 4, fontSize: 10, color: '#94A3B8' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 16, borderTop: '2px dashed #94A3B8' }} />
            <span>Planned route</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ display: 'inline-flex', gap: 2 }}>
              {[0, 1, 2].map(i => (
                <span key={i} style={{ width: 4, height: 4, borderRadius: '50%', background: '#FACC15' }} />
              ))}
            </span>
            <span>Actual track</span>
          </span>
          <span>Select a vessel or flight to compare its planned route with its actual track.</span>
        </div>
      )}
    </div>
  )
}
