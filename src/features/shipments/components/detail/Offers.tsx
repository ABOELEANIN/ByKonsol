import { perName, type Offer } from '../../lib/quote'
import { font } from './look'

const cell: React.CSSProperties = {
  ...{ padding: '6px 10px', textAlign: 'start', verticalAlign: 'top', whiteSpace: 'nowrap' },
  ...{ fontFamily: font, fontSize: 13, color: 'var(--byk-text)', borderBottom: '1px solid var(--byk-border)' },
}
const top: React.CSSProperties = { ...cell, fontSize: 12, fontWeight: 400, color: 'var(--byk-dim)' }

function Row({ offer: o }: { offer: Offer }) {
  return (
    <tr>
      <td translate="no" style={cell}>
        {o.carrier}
      </td>
      <td translate="no" style={cell}>
        {o.type ?? '—'}
      </td>
      <td style={{ ...cell, whiteSpace: 'normal', minWidth: 200 }}>
        {o.lines.map(l => (
          <div key={l.item}>
            <span translate="no">{`${l.type}: ${l.amount} ${o.currency}`}</span>{' '}
            {l.basis && <span style={{ color: 'var(--byk-dim)' }}>{perName(l.basis)}</span>}
          </div>
        ))}
      </td>
      <td translate="no" style={{ ...cell, fontWeight: 700 }}>
        {o.total === null ? '—' : `${o.total} ${o.currency}`}
      </td>
      <td translate="no" style={cell}>
        {o.departs}
      </td>
      <td style={cell}>{o.days}</td>
      <td style={cell}>{o.free ?? '—'}</td>
      <td translate="no" style={cell}>
        {o.until}
      </td>
    </tr>
  )
}

const HEADS = ['CARRIER', 'EQUIPMENT', 'PRICES', 'TOTAL', 'DEPARTURE', 'TRANSIT DAYS', 'FREE DAYS', 'VALID UNTIL']
/** The offers of one quote: a row for each carrier and equipment type */
export function Offers({ offers }: { offers: Offer[] }) {
  if (!offers.length) return null
  return (
    <div style={{ overflowX: 'auto', marginTop: 8 }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            {HEADS.map(h => (
              <th key={h} style={top}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {offers.map(o => (
            <Row key={`${o.carrier} ${o.type}`} offer={o} />
          ))}
        </tbody>
      </table>
    </div>
  )
}
