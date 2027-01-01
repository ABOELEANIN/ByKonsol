'use client'
// My MAP timeline replay: where every carrier and shipment was over the last hours or days.
import { fromBox, isoDay, momentText } from '@/shared/lib/when'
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

type Point = NonNullable<ReplayData['carriers'][string][number]>
type Moment = { i0: number; i1: number; g: number; time: string }

const round180 = (lon: number) => (lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon)

/** The place between two steps, a part g of the way; the short way round the globe */
function between(a: Point, b: Point, g: number) {
  const bl = a[1] + round180(b[1] - a[1])
  const prog = a[5] != null && b[5] != null ? a[5] + (b[5] - a[5]) * g : a[5]
  return { lat: a[0] + (b[0] - a[0]) * g, lon: round180(a[1] + (bl - a[1]) * g), prog }
}

/** The leg a carrier was on. The replay may show the other leg of the round trip: then origin and destination swap. */
function legAt(c: Carrier, leg: string | null) {
  if (leg == null || c.leg == null || leg === c.leg) return { leg: leg ?? c.leg }
  return { leg, from_code: c.to_code, to_code: c.from_code, from: c.to, to: c.from }
}

function carrierAt(c: Carrier, pts: ReplayData['carriers'][string] | undefined, { i0, i1, g, time }: Moment): Carrier {
  const a = pts?.[i0]
  const b = pts?.[i1]
  if (!a) return c
  const same = b && b[3] === a[3] && b[4] === a[4] // the same state on the same leg: it moved from a to b
  const { lat, lon, prog } = between(a, same ? b : a, g)
  const state = a[3] || c.state
  const moving = state === 'UNDERWAY'
  return {
    ...c,
    ...legAt(c, a[4]),
    ...(moving ? { progress: prog, nav: 'Under way' } : { progress: null, nav: 'Moored', speed_kmh: 0 }),
    lat,
    lon,
    heading: a[2] ?? c.heading,
    state,
    position_at: time,
  }
}

/** A shipment that was on its carrier then */
const onTheWay = (s: Ship, c: Carrier | null): Ship => ({
  ...s,
  status: 'IN_TRANSIT',
  own: null,
  place_code: null,
  place: null,
  place_kind: null,
  lat: c ? c.lat : s.lat,
  lon: c ? c.lon : s.lon,
  cx: s.cx && { ...s.cx, hold: false },
})

/** A shipment that stood at a place then */
const atPlace = (
  s: Ship,
  [status, place_code]: [string, string | null],
  p: ReplayData['places'][string] | null | undefined,
): Ship => ({
  ...s,
  status,
  own: status === s.status ? s.own : null,
  place_code,
  ...(p ? { lat: p[0], lon: p[1], place: p[2], place_kind: p[3] } : {}),
  cx: s.cx && { ...s.cx, hold: status === s.status && s.cx.hold },
})

/** The live data turned back to time t (ms): carriers moved, shipment states and places set as they were then. */
export function snapshotAt(live: MapData, rp: ReplayData, t: number): MapData {
  const t0 = Date.parse(rp.from),
    step = rp.step_min * 60000
  const x = Math.max(0, Math.min(rp.steps - 1, (t - t0) / step))
  const i0 = Math.floor(x),
    i1 = Math.min(rp.steps - 1, i0 + 1)
  const at = { i0, i1, g: x - i0, time: new Date(t).toISOString() }
  const carriers = live.carriers.map(c => carrierAt(c, rp.carriers[c.key], at))
  const byKey: Record<string, Carrier> = {}
  carriers.forEach(c => {
    byKey[c.key] = c
  })
  const shipments = live.shipments.map(s => {
    const e = rp.ships[s.id]?.[Math.round(x)]
    if (!e || (e[0] === s.status && e[1] === s.place_code)) return s
    if (e[0] === 'IN_TRANSIT') return onTheWay(s, s.carrier_key ? byKey[s.carrier_key] : null)
    return atPlace(s, e, e[1] ? rp.places[e[1]] : null)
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

const timeText = (t: number) =>
  momentText(t, lang(), {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

/** Where each day starts on the slider, as a part of its length */
function dayTicks(t0: number, t1: number) {
  const ticks: number[] = []
  for (let x = Date.parse(fromBox(`${isoDay(new Date(t0))}T24:00`)); x < t1; x += 86400e3)
    ticks.push((x - t0) / Math.max(1, t1 - t0))
  return ticks
}

type ChooseProps = { label: string; value: number; choices: [number, string][]; onChange: (n: number) => void }
const Choose = ({ label, value, choices, onChange }: ChooseProps) => (
  <select
    value={value}
    onChange={e => onChange(+e.target.value)}
    aria-label={label}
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
    {choices.map(([k, l]) => (
      <option key={k} value={k}>
        {l}
      </option>
    ))}
  </select>
)

type HeadProps = {
  when: string
  hours: number
  speed: number
  loading: boolean
  err: string
  onHours: (h: number) => void
  onSpeed: (s: number) => void
  onClose: () => void
}
function BarHead({ when, hours, speed, loading, err, onHours, onSpeed, onClose }: HeadProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', color: '#FACC15' }}>REPLAY</span>
      <b translate="no" style={{ fontSize: 13 }}>
        {loading ? '' : when}
      </b>
      {loading && <span style={{ fontSize: 12, color: '#94A3B8' }}>Loading the history…</span>}
      {err && <span style={{ fontSize: 12, color: '#FCA5A5' }}>{err}</span>}
      <span style={{ flex: 1 }} />
      <Choose label="Period" value={hours} choices={REPLAY_RANGES} onChange={onHours} />
      <Choose label="Speed" value={speed} choices={REPLAY_SPEEDS} onChange={onSpeed} />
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
  )
}

type PlayProps = { ready: boolean; playing: boolean; onPlay: (p: boolean) => void }
const PlayButton = ({ ready, playing, onPlay }: PlayProps) => (
  <button
    type="button"
    disabled={!ready}
    onClick={() => onPlay(!playing)}
    aria-label={playing ? 'Pause' : 'Play'}
    title={playing ? 'Pause' : 'Play'}
    style={{
      width: 34,
      height: 34,
      borderRadius: '50%',
      border: 'none',
      cursor: ready ? 'pointer' : 'default',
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
)

/** What the two lines of a chosen carrier mean */
const TrackKey = () => (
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
)

/** Between the panels; on a phone over the whole width */
const barPlace = (narrow: boolean, pad = { start: 0, end: 0 }) =>
  narrow
    ? { insetInlineStart: 8, insetInlineEnd: 8, bottom: 8 }
    : { insetInlineStart: pad.start + 12, insetInlineEnd: pad.end + 12, bottom: 14, maxWidth: 760 }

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
  const when = rp ? timeText(t) : ''
  const ticks = rp ? dayTicks(t0, t1) : []
  return (
    <div
      style={{
        position: 'absolute',
        zIndex: 1002,
        ...barPlace(narrow, pad),
        marginInline: 'auto',
        background: 'rgba(15,23,42,.94)',
        color: '#E2E8F0',
        borderRadius: 12,
        padding: '9px 12px 10px',
        boxShadow: '0 8px 30px rgba(0,0,0,.4)',
        fontFamily: font,
      }}
    >
      <BarHead {...{ when, hours, speed, loading, err, onHours, onSpeed, onClose }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <PlayButton ready={!!rp} playing={playing} onPlay={onPlay} />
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
      {!narrow && <TrackKey />}
    </div>
  )
}
