'use client'
import Link from '@/shared/lib/nav'
import { loadIcon } from '@/shared/lib/loadTypes'
import { NEEDS, type ShipmentLoad } from '../../lib/load'
import { PlanFrame } from '../detail/EditCard'
import { Moment } from '../detail/fields'
import { font } from '../detail/look'
import { dim, Said } from '../detail/TenderRates'
import { FitAdvice } from './FitAdvice'
import { cell, FactCells, List, OfferedRates, ShipmentNo, title, UsedEquipment } from './parts'

const link: React.CSSProperties = { color: '#129AF1', fontFamily: font, fontSize: 14, fontWeight: 700 }
type Of<R extends boolean> = Extract<ShipmentLoad, { request: R }>

/** Where a shipping request stands: loaded, waiting, ready, or what it needs first */
function OfRequest({ id, load: l }: { id: string; load: Of<true> }) {
  if (l.shipment)
    return (
      <>
        <Said text="This shipping request is loaded on a shipment." />
        <Link href={`/shipments/${l.shipment.id}`} translate="no" style={link}>
          <ShipmentNo no={l.shipment.ref} equipment={l.shipment.equipment} />
        </Link>
      </>
    )
  if (l.load)
    return (
      <>
        <Said
          text={
            l.load.status === 'SENT'
              ? 'It waits until the Logistics Manager or Director assigns one service provider.'
              : 'The service provider is assigned: the Logistics team submits it to get the shipment number.'
          }
        />
        <Link href={`/shipments/load/${l.load.id}`} style={link}>
          OPEN
        </Link>
      </>
    )
  if (l.missing) return <Said text={NEEDS[l.missing]} />
  return (
    <>
      <Said text="This shipping request is ready to be loaded on a shipment." />
      {l.may && (
        <Link href={`/shipments/load?request=${id}`} style={link}>
          LOAD ON A SHIPMENT
        </Link>
      )}
    </>
  )
}

/** The requests on a shipment, its equipment, and the rates offered beside the equipment that was used */
function OfShipment({ load: l, whole }: { load: Of<false>; whole: boolean }) {
  return (
    <>
      <div style={{ ...dim, marginBottom: 14 }}>
        <span>Service provider</span>:{' '}
        <span translate="no" style={{ fontWeight: 700, color: 'var(--byk-text)' }}>
          {l.provider ?? '—'}
        </span>
        {' · '}
        <span translate="no">{l.by ?? '—'}</span> <Moment at={l.at} />
      </div>
      <UsedEquipment used={l.equipment} />
      <FitAdvice requests={l.requests} used={l.equipment} />
      <div style={{ ...title, margin: '18px 0 6px' }}>SHIPPING REQUESTS</div>
      <List heads={['SHIPPING REQUEST', 'VENDOR OR CUSTOMER', 'ORDERS', 'ROUTE', 'WEIGHT AND VOLUME']}>
        {l.requests.map(r => (
          <tr key={r.id}>
            <td style={{ ...cell, whiteSpace: 'nowrap' }}>
              {whole ? (
                <Link href={`/shipments/${r.id}`} translate="no" style={link}>
                  {r.ref}
                </Link>
              ) : (
                <span translate="no" style={{ ...link, color: 'var(--byk-text)' }}>
                  {r.ref}
                </span>
              )}
            </td>
            <FactCells of={r} />
          </tr>
        ))}
      </List>
      <div style={{ ...title, margin: '18px 0 6px' }}>RATES OFFERED AND EQUIPMENT USED</div>
      {l.hidden || !l.offer ? (
        <Said text="Only managers see the prices of a contract." />
      ) : (
        <OfferedRates offer={l.offer} />
      )}
    </>
  )
}

type Way = { mot: string | null; truck: string | null } | null
type Props = { id: string; load: ShipmentLoad | null; way: Way; whole?: boolean }
/** THE SHIPMENT, step 3 of every process, with the picture of its mode of transport, or a neutral one while none is chosen. The numbers of its requests are links only for who may open a whole request. */
export default function LoadCard({ id, load, way, whole = false }: Props) {
  if (!load) return null
  const icon = loadIcon(way?.mot) ?? loadIcon(way?.truck) ?? 'the-shipment'
  return (
    <PlanFrame id="shipment-load" title="THE SHIPMENT" icon={icon}>
      {load.request ? <OfRequest id={id} load={load} /> : <OfShipment load={load} whole={whole} />}
    </PlanFrame>
  )
}
