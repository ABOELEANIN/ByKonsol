import { isVehicle } from '@/shared/lib/vehicles'
import { VehicleCarries, VehicleName } from '@/shared/ui/VehicleName'
import { LoadSign } from '@/shared/ui/LoadSign'
import { COMPARED_IN, money } from '../../lib/comparison'
import type { LoadOffer, RequestFacts, Used } from '../../lib/load'
import { route, size } from '../../lib/load'
import { font } from '../detail/look'
import { dim } from '../detail/TenderRates'

export const card: React.CSSProperties = {
  ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 },
  ...{ padding: '20px 24px', marginBottom: 20 },
}
export const title: React.CSSProperties = {
  ...{ fontFamily: font, fontWeight: 700, fontSize: 13, color: 'var(--byk-text)', marginBottom: 14 },
}
export const cell: React.CSSProperties = {
  ...{ padding: '10px 12px', textAlign: 'start', verticalAlign: 'top', borderBottom: '1px solid var(--byk-border)' },
  ...{ fontFamily: font, fontSize: 13, color: 'var(--byk-text)' },
}
export const GOOD = '#22C55E'

type ListProps = { heads: string[]; children: React.ReactNode }
export function List({ heads, children }: ListProps) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={i} style={{ ...cell, ...dim, fontWeight: 400, whiteSpace: 'nowrap' }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

/** Vendor or customer, orders, route and size of a request: four cells of a row */
export function FactCells({ of: r }: { of: RequestFacts }) {
  return (
    <>
      <td translate="no" style={cell}>
        {r.party ?? '—'}
      </td>
      <td translate="no" style={cell}>
        {r.orders.join(', ') || '—'}
      </td>
      <td translate="no" style={cell}>
        {route(r)}
      </td>
      <td translate="no" style={{ ...cell, whiteSpace: 'nowrap' }}>
        {size(r) || '—'}
      </td>
    </>
  )
}

export function UsedEquipment({ used }: { used: Used[] }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px', fontFamily: font, fontSize: 14 }}>
      {used.map(u => (
        <span key={u.code} style={{ color: 'var(--byk-text)' }}>
          <span translate="no" style={{ fontWeight: 600 }}>
            <LoadSign load={u.code} /> {`${u.qty.toLocaleString('en-US')} / ${u.code}`}
          </span>
          {isVehicle(u.code) && (
            <span style={{ ...dim, display: 'block' }}>
              <VehicleName code={u.code} />
              <span style={{ display: 'block' }}>
                <VehicleCarries code={u.code} />
              </span>
            </span>
          )}
        </span>
      ))}
    </div>
  )
}

const amount = (n: number | null | undefined, currency: string) =>
  n === null || n === undefined ? '—' : `${money(n)} ${currency}`

/** The rate offered for every type of equipment beside what was really used, and what that costs */
export function OfferedRates({ offer }: { offer: LoadOffer }) {
  return (
    <List heads={['EQUIPMENT', 'RATE OFFERED', 'EQUIPMENT USED', 'COST']}>
      {(offer.rates ?? []).map(r => (
        <tr key={r.code} style={{ opacity: r.qty ? 1 : 0.55 }}>
          <td translate="no" style={cell}>
            <LoadSign load={r.code} /> {r.code}
          </td>
          <td translate="no" style={cell}>
            {amount(r.rate, r.currency)}
          </td>
          <td style={{ ...cell, fontWeight: 700 }}>
            {r.qty ? <span translate="no">{r.qty.toLocaleString('en-US')}</span> : <span>Not used</span>}
          </td>
          <td translate="no" style={cell}>
            {r.qty ? amount(r.cost, r.currency) : '—'}
          </td>
        </tr>
      ))}
      {!!offer.others && (
        <tr>
          <td colSpan={3} style={cell}>
            Other services of this offer
          </td>
          <td translate="no" style={cell}>
            {amount(offer.others, COMPARED_IN)}
          </td>
        </tr>
      )}
      <tr>
        <td colSpan={3} style={{ ...cell, fontWeight: 700 }}>
          TOTAL
        </td>
        <td style={{ ...cell, fontWeight: 700 }}>
          {offer.total == null ? (
            <span>A rate or an exchange rate is missing</span>
          ) : (
            <span translate="no">{amount(offer.total, COMPARED_IN)}</span>
          )}
        </td>
      </tr>
    </List>
  )
}

/** The number of a shipment, and its equipment on the line under it */
export const ShipmentNo = ({ no, equipment }: { no: string; equipment: string | null }) => (
  <>
    {no}
    {equipment && <span style={{ display: 'block', fontWeight: 600 }}>{equipment}</span>}
  </>
)

export function Problem({ text }: { text: string }) {
  if (!text) return null
  return (
    <div role="alert" style={{ fontFamily: font, fontSize: 13, color: '#EF4444', marginBottom: 14 }}>
      {text}
    </div>
  )
}
