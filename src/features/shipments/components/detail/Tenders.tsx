'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/kit'
import { cancelTender } from '../../data/shipments'
import {
  MOST,
  providersOf,
  roleName,
  type Provider,
  type RatedService,
  type ShipmentTender,
  type Tender,
  type TenderForm,
} from '../../lib/tender'
import { font } from './look'
import { dim, nameOf, Said } from './TenderRates'

/** The button to cancel a tender asks once more before it does */
function Cancel({ cancel }: { cancel: () => Promise<string> }) {
  const [asked, setAsked] = useState(false)
  const [why, setWhy] = useState('')
  if (!asked)
    return (
      <Btn small variant="ghost" onClick={() => setAsked(true)}>
        CANCEL THE TENDER
      </Btn>
    )
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      <span style={dim}>Cancel this tender? Its number is not used again.</span>
      <Btn small variant="ghost" color="#EF4444" onClick={async () => setWhy(await cancel())}>
        YES
      </Btn>
      <Btn small variant="ghost" onClick={() => setAsked(false)}>
        NO
      </Btn>
      {why && (
        <span role="alert" style={{ ...dim, color: '#EF4444' }}>
          {why}
        </span>
      )}
    </span>
  )
}

function One({ tender: x, children }: { tender: Tender; children: React.ReactNode }) {
  return (
    <div
      role="group"
      aria-label={x.no}
      style={{ padding: '10px 0', borderBottom: '1px solid var(--byk-border)', opacity: x.open ? 1 : 0.65 }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', alignItems: 'center', fontFamily: font }}>
        <span translate="no" style={{ fontSize: 15, fontWeight: 700, color: 'var(--byk-text)' }}>
          {x.no}
        </span>
        <span style={{ fontSize: 12, fontWeight: 700, color: x.open ? '#22C55E' : 'var(--byk-dim)' }}>
          {x.open ? 'OPEN' : 'CANCELLED'}
        </span>
        <span translate="no" style={dim}>
          {[x.at.slice(0, 10), x.by].filter(Boolean).join(' · ')}
        </span>
        {children}
      </div>
      <div style={{ ...dim, fontSize: 13, marginTop: 6 }}>
        <span>Services</span>: <span translate="no">{x.services.map(nameOf).join(', ')}</span>
      </div>
      <div style={{ ...dim, fontSize: 13, marginTop: 4 }}>
        <span>Service providers</span>: <span translate="no">{x.providers.join(', ')}</span>
      </div>
    </div>
  )
}

type TendersProps = { shipmentId: string; tender: ShipmentTender; onCancelled: (now: ShipmentTender) => void }
export function Tenders({ shipmentId, tender, onCancelled }: TendersProps) {
  const router = useRouter()
  if (!tender.tenders.length) return <Said text="There is no tender yet." />
  const cancel = async (id: string) => {
    const { data, error } = await cancelTender(createClient(), { p_shipment: shipmentId, p_tender: id })
    if (error) return errorText(error)
    onCancelled(data as ShipmentTender)
    router.refresh()
    return ''
  }
  return tender.tenders.map(x => (
    <One key={x.id} tender={x}>
      {x.open && tender.may && <Cancel cancel={() => cancel(x.id)} />}
    </One>
  ))
}

const head: React.CSSProperties = {
  ...{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em', marginBottom: 8 },
  ...{ borderBottom: '1px solid var(--byk-border)', paddingBottom: 6 },
}
type TickProps = { on: boolean; off?: boolean; set: (on: boolean) => void; children: React.ReactNode }
function Tick({ on, off, set, children }: TickProps) {
  return (
    <label
      style={{
        ...{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', opacity: off ? 0.5 : 1 },
        ...{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)', cursor: off ? 'default' : 'pointer' },
      }}
    >
      <input type="checkbox" checked={on} disabled={off} onChange={e => set(e.target.checked)} />
      <span style={{ minWidth: 0 }}>{children}</span>
    </label>
  )
}

function Who({ provider: p }: { provider: Provider }) {
  return (
    <>
      <span translate="no">{p.name}</span>
      <span style={{ ...dim, display: 'block' }}>
        {p.roles.map(r => (
          <span key={r} style={{ marginInlineEnd: 8 }}>
            {roleName(r)}
          </span>
        ))}
        {!p.set && <span style={{ color: '#F97316' }}>Its modes of transport are not set yet</span>}
      </span>
    </>
  )
}

type NewProps = {
  services: RatedService[]
  providers: Provider[]
  form: TenderForm
  set: (key: string, value: string) => void
}
/** A new tender: the services that need a spot quote, and up to five service providers */
export function NewTender({ services, providers, form, set }: NewProps) {
  const full = providersOf(form).length >= MOST
  const row = (key: string, off: boolean, what: React.ReactNode) => (
    <Tick key={key} on={!!form[key]} off={off} set={on => set(key, on ? 'Y' : '')}>
      {what}
    </Tick>
  )
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '18px 24px' }}>
      <div role="group" aria-label="SERVICES">
        <div style={head}>SERVICES</div>
        {services.map(s => row('s:' + s.item, false, <span translate="no">{nameOf(s)}</span>))}
      </div>
      <div role="group" aria-label="SERVICE PROVIDERS">
        <div style={head}>
          <span>SERVICE PROVIDERS</span>{' '}
          <span translate="no">
            {providersOf(form).length} / {MOST}
          </span>
        </div>
        {providers.map(p => row('p:' + p.id, full && !form['p:' + p.id], <Who provider={p} />))}
        {!providers.length && (
          <Said text="No service provider works with this mode of transport yet. Set it in External Organizations." />
        )}
      </div>
    </div>
  )
}
