'use client'
// Live status of a courier parcel, for Portal Admins. API: POST /api/route/parcel (17TRACK).
import { useState } from 'react'
import { Badge, Btn, C, errMsg, mono } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'
import type { Parcel } from '../lib/connectors/track17'

const STATUS = new Map([
  ['NotFound', ['Not found at the courier yet', C.muted]],
  ['InfoReceived', ['The courier has the details, not the parcel', C.muted]],
  ['InTransit', ['On its way', C.blue]],
  ['AvailableForPickup', ['Ready for pick-up', '#FBBF24']],
  ['OutForDelivery', ['Out for delivery', C.blue]],
  ['DeliveryFailure', ['Could not be delivered', '#EF4444']],
  ['Delivered', ['Delivered', C.green]],
  ['Exception', ['Something is wrong with the parcel', '#EF4444']],
  ['Expired', ['No news for a long time', C.muted]],
])

const timeOf = (at: string) =>
  `${momentText(at, 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`

async function look(courier: string, number: string): Promise<Parcel> {
  const r = await fetch('/api/route/parcel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ courier, number }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !Array.isArray(j?.events)) throw new Error(j?.error || 'Tracking failed')
  return j
}

function Found({ parcel }: { parcel: Parcel }) {
  const [words, color] = STATUS.get(parcel.status ?? '') ?? [
    '17TRACK is looking it up. Try again in a few minutes.',
    C.muted,
  ]
  return (
    <div style={{ marginTop: 14 }}>
      <Badge color={color}>{words}</Badge>
      {parcel.expected && (
        <div style={{ marginTop: 10, fontSize: 13 }}>
          <span style={{ color: C.muted }}>EXPECTED DELIVERY</span>{' '}
          <span style={{ fontFamily: mono }}>{timeOf(parcel.expected)}</span>
        </div>
      )}
      {parcel.events.map((e, i) => (
        <div key={`${e.time}-${i}`} style={{ marginTop: 10, fontSize: 13, lineHeight: 1.5 }}>
          {e.time && <div style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>{timeOf(e.time)}</div>}
          <div translate="no">{[e.text, e.place].filter(Boolean).join(' · ')}</div>
        </div>
      ))}
    </div>
  )
}

export function ParcelStatus({ courier, number }: { courier: string; number: string }) {
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<Parcel | null>(null)
  const [error, setError] = useState('')

  async function run() {
    setBusy(true)
    setError('')
    try {
      setFound(await look(courier, number))
    } catch (e) {
      setError(errMsg(e))
    }
    setBusy(false)
  }

  return (
    <div style={{ marginTop: 14 }}>
      <Btn variant="ghost" onClick={run} disabled={busy}>
        {busy ? 'ASKING…' : 'LIVE STATUS'}
      </Btn>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 6 }}>
        For Portal Admins. The first look at a parcel uses one parcel of 17TRACK, later looks are free.
      </div>
      {error && (
        <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginTop: 10 }}>
          {error}
        </div>
      )}
      {found && <Found parcel={found} />}
    </div>
  )
}
