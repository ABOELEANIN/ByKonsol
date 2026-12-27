import { LoadSign } from '@/shared/ui/LoadSign'
import { COMPARED_IN, money, offerKey, type ComparedOffer, type Comparison } from '../../lib/comparison'
import { font } from '../detail/look'

const cell: React.CSSProperties = {
  ...{ padding: '10px 12px', textAlign: 'start', verticalAlign: 'top', whiteSpace: 'nowrap' },
  ...{ fontFamily: font, fontSize: 13, color: 'var(--byk-text)', borderBottom: '1px solid var(--byk-border)' },
}
const top: React.CSSProperties = { ...cell, fontSize: 12, fontWeight: 400, color: 'var(--byk-dim)' }
const small: React.CSSProperties = { display: 'block', fontSize: 12, color: 'var(--byk-dim)' }
const good = '#22C55E'

function Better({ on, name }: { on: boolean; name: string }) {
  if (!on) return null
  return <span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: good }}>{name}</span>
}

function Total({ offer: o }: { offer: ComparedOffer }) {
  return (
    <td style={{ ...cell, fontWeight: 700, color: o.rate ? good : 'var(--byk-text)' }}>
      <span translate="no">{o.compared === null ? '—' : `${money(o.compared)} ${COMPARED_IN}`}</span>
      {o.currency !== COMPARED_IN && <span translate="no" style={small}>{`${money(o.total)} ${o.currency}`}</span>}
      {o.compared === null && <span style={small}>No exchange rate</span>}
      <Better on={o.rate} name="BETTER RATE" />
    </td>
  )
}

/** Its price in EGP for each equipment type; those that do not count for this cargo are pale */
function Prices({ offer: o }: { offer: ComparedOffer }) {
  return o.types.map(x => (
    <td
      key={x.code}
      translate="no"
      style={{ ...cell, color: x.lowest ? good : undefined, opacity: x.counts ? 1 : 0.5 }}
    >
      {x.amount === null ? '—' : money(x.amount)}
    </td>
  ))
}

type RowProps = { offer: ComparedOffer; on: boolean; pick: ((key: string) => void) | null }
function Row({ offer: o, on, pick }: RowProps) {
  return (
    <tr style={{ background: on ? 'color-mix(in srgb, #129AF1 12%, transparent)' : undefined }}>
      <td style={cell}>
        <input
          type="radio"
          name="offer"
          aria-label={`${o.provider_name} · ${o.carrier_name}`}
          checked={on}
          disabled={!pick || o.expired}
          onChange={() => pick?.(offerKey(o))}
        />
      </td>
      <td style={cell}>
        <span translate="no" style={{ fontWeight: 600 }}>
          {o.provider_name}
        </span>
        <span translate="no" style={small}>
          {o.ref}
        </span>
        {o.late && <span style={{ ...small, color: '#F97316' }}>LATE</span>}
      </td>
      <td translate="no" style={cell}>
        {o.carrier_name}
      </td>
      <Prices offer={o} />
      <Total offer={o} />
      <td style={{ ...cell, fontWeight: 700, color: o.time ? good : undefined }}>
        {o.days}
        <Better on={o.time} name="BETTER TRANSIT TIME" />
      </td>
      <td translate="no" style={cell}>
        {o.departs}
      </td>
      <td style={cell}>{o.free ?? '—'}</td>
      <td style={cell}>
        <span translate="no">{o.until}</span>
        {o.expired && <span style={{ ...small, color: '#EF4444' }}>EXPIRED</span>}
      </td>
    </tr>
  )
}

type Props = { comparison: Comparison; selected: string; pick: ((key: string) => void) | null }
/** Every offer of a tender, one row for each service provider and carrier */
export function OfferTable({ comparison: c, selected, pick }: Props) {
  const types = c.offers[0]?.types ?? []
  const head = (name: string) => (
    <th key={name} style={top}>
      {name}
    </th>
  )
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            {['', 'SERVICE PROVIDER', 'CARRIER'].map(head)}
            {types.map(x => (
              <th key={x.code} translate="no" style={top}>
                <LoadSign load={x.code} /> {x.code}
              </th>
            ))}
            {['TOTAL', 'TRANSIT DAYS', 'DEPARTURE', 'FREE DAYS', 'VALID UNTIL'].map(head)}
          </tr>
        </thead>
        <tbody>
          {c.offers.map(o => (
            <Row key={offerKey(o)} offer={o} on={selected === offerKey(o)} pick={pick} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
