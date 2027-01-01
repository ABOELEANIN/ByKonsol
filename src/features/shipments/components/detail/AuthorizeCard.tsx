'use client'
import { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Btn } from '@/shared/ui/kit'
import { authorizeShipment } from '../../data/shipments'
import { AUTHORIZED, changedOf, CHECK_STATES, checkWords, mayGive, WHO, type Authorization } from '../../lib/authorize'
import { useChange } from './bookingPapers'
import { PlanFrame } from './EditCard'
import { Moment, Shown } from './fields'
import { Words, Wrong } from './journeyParts'
import { font } from './look'

const text: React.CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }
const row: React.CSSProperties = {
  ...{ ...text, display: 'flex', flexWrap: 'wrap', gap: '4px 14px', padding: '8px 0' },
  ...{ borderBottom: '1px solid var(--byk-border)' },
}
const COLORS = { YES: '#22C55E', NO: '#EF4444', LOOK: '#F59E0B' }

function Checks({ a }: { a: Authorization }) {
  return (
    <ul style={{ listStyle: 'none', margin: '0 0 12px', padding: 0 }}>
      {a.checks.map(c => (
        <li key={c.code} style={row}>
          <span style={{ color: COLORS[c.ok], fontWeight: 600, minWidth: 110 }}>{CHECK_STATES[c.ok]}</span>
          <span style={{ flex: '1 1 260px' }}>{checkWords(c)}</span>
          {c.what && <Shown value={c.what} />}
        </li>
      ))}
    </ul>
  )
}

const Changed = ({ keys }: { keys: string[] | null }) => changedOf(keys).map(w => <span key={w}>{w}</span>)

function History({ a }: { a: Authorization }) {
  return a.history.map(h => (
    <div key={h.id} style={{ ...row, color: 'var(--byk-dim)' }}>
      <span>{WHO[h.as]}</span>
      <Shown value={h.by ?? ''} />
      <Moment at={h.at} />
      {h.reason && <Shown words value={h.reason} />}
      {h.ended && (
        <>
          <span>Ended</span>
          <Moment at={h.ended} />
          {h.ended_why && <Shown words value={h.ended_why} />}
          <Changed keys={h.changed} />
        </>
      )}
    </div>
  ))
}

type Change = ReturnType<typeof useChange<Authorization>>
type PartProps = { id: string; a: Authorization; c: Change }
/** Customs says it with one press; a manager of Logistics says why it is not Customs */
function Give({ id, a, c }: PartProps) {
  const [reason, setReason] = useState('')
  const instead = a.as === 'LOGISTICS_TEAM'
  const give = () => c.run(authorizeShipment(createClient(), { shipment: id, action: 'GIVE_IT', reason }))
  return (
    <>
      <Words label={instead ? 'WHY YOU AUTHORIZE IT INSTEAD OF CUSTOMS *' : 'NOTE'} value={reason} set={setReason} />
      <Btn disabled={c.busy || (instead && !reason.trim())} onClick={give}>
        AUTHORIZE THIS SHIPMENT
      </Btn>
    </>
  )
}
function TakeBack({ id, c }: PartProps) {
  const [reason, setReason] = useState<string | null>(null)
  if (reason === null)
    return (
      <Btn variant="ghost" onClick={() => setReason('')}>
        TAKE THE AUTHORIZATION BACK
      </Btn>
    )
  const end = () => c.run(authorizeShipment(createClient(), { shipment: id, action: 'END', reason }))
  return (
    <>
      <Words label="REASON *" value={reason} set={setReason} />
      <div style={{ display: 'flex', gap: 10 }}>
        <Btn disabled={c.busy || !reason.trim()} onClick={end}>
          TAKE IT BACK
        </Btn>
        <Btn variant="ghost" disabled={c.busy} onClick={() => setReason(null)}>
          CANCEL
        </Btn>
      </div>
    </>
  )
}

/** Before the booking of an import: what has to be complete, and the one confirmation by Customs */
export default function AuthorizeCard(props: { shipmentId: string; authorization: Authorization | null }) {
  const router = useRouter()
  const [now, setNow] = useState<Authorization | null>(null)
  const c = useChange<Authorization>(x => {
    setNow(x)
    router.refresh()
  })
  const a = now ?? props.authorization
  if (!a) return null
  const Part = a.open && a.as && a.state === 'GIVEN' ? TakeBack : mayGive(a) ? Give : null
  return (
    <PlanFrame id="shipment-authorization" title="AUTHORIZATION BY CUSTOMS">
      <div role="status" style={{ ...text, fontWeight: 700, color: a.state === 'GIVEN' ? '#22C55E' : undefined }}>
        {AUTHORIZED[a.state]}
      </div>
      {a.state === 'CHANGED' && (
        <div style={{ ...row, borderBottom: 'none' }}>
          <span>What changed:</span>
          <Changed keys={a.changed} />
        </div>
      )}
      <Checks a={a} />
      <Wrong text={c.why} />
      {Part && <Part key={a.state} {...{ id: props.shipmentId, a, c }} />}
      <History a={a} />
    </PlanFrame>
  )
}
