'use client'
import { useT } from '@/infra/i18n/client'
import { itemDisplayName } from '@/shared/lib/itemName'
import { amountOf, basisName, scopeOf } from '@/shared/lib/priceScope'
import { byMove } from '../../lib/services'
import { pricesSaid, ratesOf, SPOT, type RatedService, type RateForm } from '../../lib/tender'
import { font } from './look'

export const nameOf = (s: { name: string; names: Record<string, string> | null }) =>
  itemDisplayName({ description: s.name, names: s.names })
export const dim: React.CSSProperties = { fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }
const line: React.CSSProperties = {
  ...{ display: 'flex', flexWrap: 'wrap', gap: '6px 20px', justifyContent: 'space-between', padding: '9px 0' },
  ...{ borderBottom: '1px solid var(--byk-border)', fontFamily: font, fontSize: 14, color: 'var(--byk-text)' },
}
const WAY = { CONTRACT: 'Contract', TARIFF: 'Tariff', SPOT: 'Spot quote' } as const

export function Said({ text }: { text: string }) {
  return (
    <div role="status" style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-dim)', marginBottom: 10 }}>
      {text}
    </div>
  )
}

/** The prices of the rate a service uses; nothing for somebody who may not see prices */
function Prices({ service }: { service: RatedService }) {
  const prices = service.rates.find(r => r.contract === service.contract)?.prices
  if (!prices?.length) return null
  return (
    <span style={{ ...dim, display: 'block' }}>
      {prices.map((p, i) => (
        <span key={i} style={{ marginInlineEnd: 12 }}>
          <span translate="no">{amountOf(p)}</span> <span>{basisName(p.basis)}</span>
          {scopeOf(p) && (
            <span translate="no" style={{ marginInlineStart: 4 }}>
              {scopeOf(p)}
            </span>
          )}
        </span>
      ))}
    </span>
  )
}

function Decision({ service: s }: { service: RatedService }) {
  if (!s.way) return <span style={dim}>{s.rates.length ? 'Not decided yet' : 'No contract or tariff'}</span>
  return (
    <span style={{ textAlign: 'end' }}>
      <span style={{ fontWeight: 700, color: s.way === 'SPOT' ? '#F97316' : '#22C55E' }}>{WAY[s.way]}</span>
      {s.used && <span translate="no">{['', s.used.party, s.used.no].filter(x => x !== null).join(' · ')}</span>}
      {s.tender && <span translate="no">{` · ${s.tender}`}</span>}
      {s.assigned && <span translate="no">{` · ${s.assigned.provider} · ${s.assigned.carrier}`}</span>}
      <Prices service={s} />
    </span>
  )
}

/** The services under their node, in the order of the journey */
export function Nodes({ services, row }: { services: RatedService[]; row: (s: RatedService) => React.ReactNode }) {
  return byMove(services).map(n => (
    <div key={n.move} role="group" aria-label={n.label} style={{ marginBottom: 20 }}>
      <div style={{ fontFamily: font, fontSize: 13, fontWeight: 700, color: '#129AF1', padding: '6px 0' }}>
        {n.label}
      </div>
      {n.services.map(row)}
    </div>
  ))
}

export function Rates({ services }: { services: RatedService[] }) {
  const row = (s: RatedService) => (
    <div key={s.item} role="group" aria-label={nameOf(s)} style={line}>
      <span translate="no">{nameOf(s)}</span>
      <Decision service={s} />
    </div>
  )
  return <Nodes services={services} row={row} />
}

type ChoiceProps = { services: RatedService[]; form: RateForm; set: (item: string, value: string) => void }
export function RateChoice({ services, form, set }: ChoiceProps) {
  const t = useT()
  const row = (s: RatedService) => (
    <label key={s.item} style={line}>
      <span>
        <span translate="no">{nameOf(s)}</span>
        {s.tender && (
          <span style={{ ...dim, display: 'block' }}>
            <span>In an open tender</span> <span translate="no">{s.tender}</span>
          </span>
        )}
      </span>
      <select
        className="byk-input"
        value={form[s.item] ?? ''}
        disabled={!!s.tender}
        onChange={e => set(s.item, e.target.value)}
        style={{
          ...{ minWidth: 260, maxWidth: '100%', padding: '8px 10px', borderRadius: 6, fontFamily: font, fontSize: 13 },
          ...{ background: 'var(--byk-bg)', border: '1px solid var(--byk-border)', color: 'var(--byk-text)' },
        }}
      >
        {!form[s.item] && <option value="">—</option>}
        {ratesOf(s).map(r => (
          <option key={r.contract} value={r.contract} translate="no">
            {[t(WAY[r.way]), r.party, r.no, pricesSaid(r)].filter(Boolean).join(' · ')}
          </option>
        ))}
        <option value={SPOT}>{t('Spot quote')}</option>
      </select>
    </label>
  )
  return <Nodes services={services} row={row} />
}
