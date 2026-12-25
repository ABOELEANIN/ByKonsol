'use client'
// TRUCK ROUTE screen (20 Dec 2026): truck distance, driving time and arrival estimate (Valhalla, OpenStreetMap).
// RPCs: fn_unlocode_search (place picker), fn_truck_shipments (LIN / LOU shipments of the company). API: POST /api/route/truck.
import { FromTo } from '@/shared/ui/FromTo'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import type { Db } from '@/infra/supabase/types'
import { truckShipments, unlocodeSearch } from '../data/map'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { rowsOf, unread } from '@/shared/lib/answers'
import { useLatest } from '@/shared/lib/useLatest'
import { Badge, Btn, C, Empty, Field, Input, PageHeader, Panel, Select, errMsg, mono, useToast } from '@/shared/ui/kit'

type Opt = { value: string; label: string }
const YESNO: Opt[] = [
  { value: 'NO', label: 'NO' },
  { value: 'YES', label: 'YES' },
]
const pad = (n: number) => String(n).padStart(2, '0')
const localNow = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
/** What is asked: the code of a place that was chosen or typed with its name, or coordinates without spaces */
const placeOf = (typed: string) =>
  /^[A-Z]{2}[A-Z0-9]{3} · /.test(typed)
    ? typed.slice(0, 5)
    : /^-?\d/.test(typed)
      ? typed.replace(/\s/g, '')
      : typed.trim()
const hm = (min: number) => `${Math.floor(min / 60)} h ${pad(min % 60)} min`

type TruckShip = {
  id: string
  reference: string
  module_code: string
  from_code: string | null
  to_code: string | null
}
type RoutePlace = { code?: string; name?: string }
/** The answer of POST /api/route/truck. */
type TruckRoute = {
  km: number
  minutes: number
  has_toll: boolean
  has_highway: boolean
  has_ferry: boolean
  from: RoutePlace | null
  to: RoutePlace | null
}

const place = (p: RoutePlace | null | undefined) => (p ? `${p.code || ''} ${p.name ? '· ' + p.name : ''}`.trim() : '')

/** Distance, driving time and arrival, with what the road has on it */
function Answer({ res, depart }: { res: TruckRoute; depart: string }) {
  const eta = depart ? new Date(new Date(depart).getTime() + res.minutes * 60000) : null
  return (
    <div style={{ padding: 16 }}>
      <div style={{ fontSize: 13, color: C.muted, marginBottom: 12 }}>
        <FromTo from={place(res.from)} to={place(res.to)} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
        <div>
          <div style={{ fontSize: 11, color: C.muted }}>DISTANCE</div>
          <div style={{ fontFamily: mono, fontSize: 22 }}>{res.km.toLocaleString()} km</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: C.muted }}>DRIVING TIME</div>
          <div style={{ fontFamily: mono, fontSize: 22 }}>{hm(res.minutes)}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: C.muted }}>ESTIMATED ARRIVAL</div>
          <div style={{ fontFamily: mono, fontSize: 22 }}>{eta ? eta.toLocaleString() : ''}</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        {res.has_toll && <Badge color={'#FBBF24'}>TOLL ROAD</Badge>}
        {res.has_highway && <Badge color={C.green}>HIGHWAY</Badge>}
        {res.has_ferry && <Badge color={C.red}>FERRY</Badge>}
      </div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 12, lineHeight: 1.6 }}>
        Driving time only. Add rest breaks, loading and border or customs waiting time.
      </div>
      <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>
        Routing: Valhalla · Map data © OpenStreetMap contributors
      </div>
    </div>
  )
}

/** The places that fit what is typed */
function usePlaces(supabase: Db, flash: ReturnType<typeof useToast>['flash']) {
  const [ports, setPorts] = useState<Opt[]>([])
  const newest = useLatest()
  async function findPort(q: string) {
    if (q.length < 2 || /^-?\d/.test(q)) return
    const counts = newest()
    const { data, error } = await unlocodeSearch(supabase, { p_q: q, p_limit: 20 })
    if (!counts()) return
    if (error) return flash(errMsg(error), false)
    setPorts(
      ((data || []) as { code?: string; unl_code?: string; name?: string; unl_name?: string }[]).map(p => ({
        value: p.code || p.unl_code || '',
        label: `${p.code || p.unl_code} · ${p.name || p.unl_name || ''}`,
      })),
    )
  }
  return { ports, findPort }
}

export default function TruckRouteClient({ companyName }: { companyName: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [weight, setWeight] = useState('40')
  const [height, setHeight] = useState('4')
  const [length, setLength] = useState('16.5')
  const [hazmat, setHazmat] = useState('NO')
  const [depart, setDepart] = useState(localNow())
  const { ports, findPort } = usePlaces(supabase, flash)
  const [ships, setShips] = useState<TruckShip[]>([])
  const [ship, setShip] = useState('')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<TruckRoute | null>(null)

  const [why, setWhy] = useState('')
  const newestRoute = useLatest()
  // a distance belongs to the places and the truck it was calculated for
  useEffect(() => {
    newestRoute()
    setRes(null)
  }, [newestRoute, from, to, weight, height, length, hazmat])

  const load = useCallback(async () => {
    const answer = await truckShipments(supabase)
    setWhy(unread(answer))
    setShips(rowsOf<TruckShip>(answer.data))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])

  function pickShip(id: string) {
    setShip(id)
    const s = ships.find(x => x.id === id)
    if (!s) return
    // a place the shipment does not have stays empty: the one of the shipment chosen before is not its place
    setFrom(s.from_code || '')
    setTo(s.to_code || '')
  }
  async function run() {
    if (!from.trim() || !to.trim()) {
      flash('Pick a FROM and a TO place', false)
      return
    }
    setBusy(true)
    setRes(null)
    const counts = newestRoute()
    try {
      const r = await fetch('/api/route/truck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: placeOf(from),
          to: placeOf(to),
          weight_t: weight,
          height_m: height,
          length_m: length,
          hazmat: hazmat === 'YES',
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || typeof j?.km !== 'number') flash(j?.error || 'Route failed', false)
      else if (counts()) setRes(j)
    } catch (e) {
      flash(errMsg(e), false)
    }
    setBusy(false)
  }
  const shipOpts: Opt[] = ships.map(s => ({
    value: s.id,
    label: `${s.reference} · ${s.module_code} · ${s.from_code || '?'} → ${s.to_code || '?'}`,
  }))

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker={companyName.toUpperCase()}
        title="TRUCK ROUTE"
        sub="TRUCK DISTANCE, DRIVING TIME AND ARRIVAL ESTIMATE"
      />
      <NoAnswer why={why} again={load} />
      <Panel>
        <div style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 12 }}>
          <Field label="SHIPMENT (LIN / LOU)">
            <Select value={ship} onChange={(v: string) => pickShip(v)} placeholder="None" options={shipOpts} />
          </Field>
          <Field label="FROM" required>
            <Input
              list="byk-tr-ports"
              value={from}
              placeholder="EGALY or 30.04,31.23"
              onChange={e => {
                setFrom(e.target.value.toUpperCase())
                findPort(e.target.value)
              }}
            />
          </Field>
          <Field label="TO" required>
            <Input
              list="byk-tr-ports"
              value={to}
              placeholder="EGCAI or 31.20,29.91"
              onChange={e => {
                setTo(e.target.value.toUpperCase())
                findPort(e.target.value)
              }}
            />
          </Field>
          <datalist id="byk-tr-ports">
            {ports.map(p => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </datalist>
          <Field label="TRUCK WEIGHT (T)">
            <Input value={weight} onChange={e => setWeight(e.target.value)} />
          </Field>
          <Field label="TRUCK HEIGHT (M)">
            <Input value={height} onChange={e => setHeight(e.target.value)} />
          </Field>
          <Field label="TRUCK LENGTH (M)">
            <Input value={length} onChange={e => setLength(e.target.value)} />
          </Field>
          <Field label="DANGEROUS GOODS">
            <Select value={hazmat} onChange={(v: string) => setHazmat(v)} options={YESNO} />
          </Field>
          <Field label="DEPARTURE">
            <Input type="datetime-local" value={depart} onChange={e => setDepart(e.target.value)} />
          </Field>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <Btn disabled={busy} onClick={run}>
              {busy ? 'CALCULATING…' : 'CALCULATE ROUTE'}
            </Btn>
          </div>
        </div>
      </Panel>
      <div style={{ height: 16 }} />
      <Panel>
        {!res ? <Empty>PICK TWO PLACES AND PRESS CALCULATE ROUTE</Empty> : <Answer res={res} depart={depart} />}
      </Panel>
      {node}
    </div>
  )
}
