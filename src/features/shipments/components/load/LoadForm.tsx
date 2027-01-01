'use client'
import Link, { useRouter } from '@/shared/lib/nav'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { Btn, Field, Input } from '@/shared/ui/kit'
import { decideLoad, stepLoad } from '../../data/load'
import { COMPARED_IN, money } from '../../lib/comparison'
import type { Load } from '../../lib/load'
import { Moment } from '../detail/fields'
import { font } from '../detail/look'
import { dim, Said } from '../detail/TenderRates'
import { FitAdvice } from './FitAdvice'
import { card, cell, FactCells, GOOD, List, OfferedRates, Problem, ShipmentNo, title, UsedEquipment } from './parts'
import { STATUS } from './status'

const WHY = {
  OWN: 'You prepared this: another person has to approve it',
  FOR_PREPARER: 'You stand in for the person who prepared this: another manager has to decide',
  DIRECTOR: 'The Logistics Director approves this',
  OTHER_AREA: 'The Logistics Manager or Director assigns the service provider.',
} as const

type Offer = Load['offers'][number]
type OfferProps = { offer: Offer; on: boolean; pick: ((key: string) => void) | null; several: boolean }
function OneOffer({ offer: o, on, pick, several }: OfferProps) {
  return (
    <div
      role="group"
      aria-label={o.name}
      style={{ border: `1px solid ${on ? '#129AF1' : 'var(--byk-border)'}`, borderRadius: 8, padding: 16 }}
    >
      <label style={{ display: 'flex', gap: 10, fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>
        {several && <input type="radio" name="provider" checked={on} disabled={!pick} onChange={() => pick?.(o.key)} />}
        <span>
          <span translate="no" style={{ fontWeight: 700 }}>
            {[o.name, o.carrier].filter(Boolean).join(' · ')}
          </span>
          <span translate="no" style={{ ...dim, display: 'block' }}>
            {[...o.sources.map(s => s.no), o.requests.join(', ')].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span style={{ marginInlineStart: 'auto', textAlign: 'end' }}>
          <span translate="no" style={{ fontWeight: 700, color: o.better ? GOOD : undefined }}>
            {o.total == null ? '—' : `${money(o.total)} ${COMPARED_IN}`}
          </span>
          {several && o.better && <span style={{ ...dim, display: 'block', color: GOOD }}>BETTER RATE</span>}
          {o.days !== null && (
            <span style={{ ...dim, display: 'block' }}>
              <span>Transit days</span>: <span translate="no">{o.days}</span>
            </span>
          )}
        </span>
      </label>
      <div style={{ marginTop: 10 }}>
        {o.hidden ? <Said text="Only managers see the prices of a contract." /> : <OfferedRates offer={o} />}
      </div>
    </div>
  )
}

/** Who sent it, who decided, and the shipment that came of it */
function Standing({ load: l }: { load: Load }) {
  const [name, color] = STATUS[l.status]
  return (
    <div style={{ ...card, fontFamily: font, fontSize: 14, color: 'var(--byk-text)', display: 'grid', gap: 6 }}>
      <span style={{ fontWeight: 700, color }}>{name}</span>
      {l.shipment && (
        <Link href={`/shipments/${l.shipment.id}`} translate="no" style={{ color: '#129AF1', fontWeight: 700 }}>
          <ShipmentNo no={l.shipment.ref} equipment={l.shipment.equipment} />
        </Link>
      )}
      {l.provider_name && (
        <span>
          <span>Service provider</span>:{' '}
          <span translate="no" style={{ fontWeight: 700 }}>
            {l.provider_name}
          </span>
        </span>
      )}
      <span style={dim}>
        <span>Sent by</span> <span translate="no">{l.by ?? '—'}</span> <Moment at={l.sent} />
      </span>
      {l.status === 'SENT' && (
        <span style={dim}>
          {l.mailed ? 'E-mail sent' : 'No e-mail was sent. The shipment stands on the page APPROVALS.'}
        </span>
      )}
      {l.note && (
        <span style={dim}>
          <span>Note</span>: <span>{l.note}</span>
        </span>
      )}
      {l.decided && (
        <span style={dim}>
          <span>Decided by</span> <span translate="no">{l.decider ?? '—'}</span> <Moment at={l.decided} />
        </span>
      )}
      {l.reason && (
        <span style={dim}>
          <span>Reason</span>: <span>{l.reason}</span>
        </span>
      )}
    </div>
  )
}

type DecideProps = { busy: boolean; chosen: string; decide: (ok: boolean, note: string) => void }
function Decide({ busy, chosen, decide }: DecideProps) {
  const [note, setNote] = useState('')
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', marginTop: 16 }}>
      <div style={{ flex: '1 1 280px' }}>
        <Field label="REASON">
          <Input value={note} maxLength={2000} onChange={e => setNote(e.target.value)} />
        </Field>
      </div>
      <Btn disabled={busy || !chosen} onClick={() => decide(true, note)}>
        ASSIGN THIS SERVICE PROVIDER
      </Btn>
      <Btn variant="ghost" color="#EF4444" disabled={busy || !note.trim()} onClick={() => decide(false, note)}>
        REFUSE
      </Btn>
    </div>
  )
}

/** The last step of the Logistics team, or taking the requests off again */
function Steps({ load: l, busy, step }: { load: Load; busy: boolean; step: (action: 'SUBMIT' | 'CANCEL') => void }) {
  if (!l.may) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
      {l.status === 'ASSIGNED' && (
        <Btn disabled={busy} onClick={() => step('SUBMIT')}>
          SUBMIT AND GET THE SHIPMENT NUMBER
        </Btn>
      )}
      <Btn variant="ghost" color="#EF4444" disabled={busy} onClick={() => step('CANCEL')}>
        TAKE THE REQUESTS OFF
      </Btn>
    </div>
  )
}

/** Requests that are put on one shipment: the service providers side by side for the chosen equipment, and the decision */
export default function LoadForm({ load }: { load: Load }) {
  const router = useRouter()
  const [now, setNow] = useState(load)
  const [picked, setPicked] = useState(load.provider ?? load.offers.find(o => o.better)?.key ?? '')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const kept = async (answer: ReturnType<typeof stepLoad>) => {
    setBusy(true)
    setWhy('')
    const { data, error } = await answer
    setBusy(false)
    if (error) return setWhy(errorText(error))
    const got = recordOf<Load>(data)
    if (!got) return setWhy('Something went wrong. Please try again.')
    setNow(got)
    if (got.shipment) router.push(`/shipments/${got.shipment.id}`)
  }
  const decide = (ok: boolean, note: string) =>
    void kept(decideLoad(createClient(), { p_load: now.id, p_ok: ok, p_provider: picked, p_note: note }))
  const several = now.offers.length > 1
  return (
    <>
      <Problem text={why} />
      <Standing load={now} />
      <Steps load={now} busy={busy} step={action => void kept(stepLoad(createClient(), now.id, action))} />
      <div style={card}>
        <div style={title}>SHIPPING REQUESTS</div>
        <List heads={['SHIPPING REQUEST', 'VENDOR OR CUSTOMER', 'ORDERS', 'ROUTE', 'WEIGHT AND VOLUME']}>
          {now.requests.map(r => (
            <tr key={r.id}>
              <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                <Link href={`/shipments/${r.id}`} translate="no" style={{ color: '#129AF1', fontWeight: 600 }}>
                  {r.ref}
                </Link>
              </td>
              <FactCells of={r} />
            </tr>
          ))}
        </List>
      </div>
      <div style={card}>
        <div style={title}>EQUIPMENT</div>
        <UsedEquipment used={now.equipment} />
        <FitAdvice requests={now.requests} used={now.equipment} />
      </div>
      <div style={card}>
        <div style={title}>{several ? 'SERVICE PROVIDERS SIDE BY SIDE' : 'SERVICE PROVIDER'}</div>
        <div
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 16 }}
        >
          {now.offers.map(o => (
            <OneOffer
              key={o.key}
              {...{ offer: o, several, on: picked === o.key, pick: now.decide ? setPicked : null }}
            />
          ))}
        </div>
        {now.why && (
          <div style={{ marginTop: 14 }}>
            <Said text={WHY[now.why]} />
          </div>
        )}
        {now.decide && <Decide {...{ busy, decide, chosen: picked }} />}
      </div>
    </>
  )
}
