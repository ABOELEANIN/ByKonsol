import { incotermLabel } from '@/shared/lib/incoterms'
import { loadLabel, loadRule, truckLabel } from '@/shared/lib/loadTypes'
import { isVehicle } from '@/shared/lib/vehicles'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { LoadSign } from '@/shared/ui/LoadSign'
import { fmtDate, fmtNum, motText, type Ship } from '../../lib/mapLib'
import { trucksOf, vehiclesOf } from '../../lib/vehiclesOf'
import { FlowBadge } from './lines'
import { CarrierLink, carrierWord, Row } from './parts'

/** An amount with its unit, nothing when it is not known */
const amount = (n: number | null | undefined, unit = '', digits = 0) =>
  n == null ? null : `${fmtNum(n, digits)} ${unit}`.trim()

/** A load type or a truck: its picture and its name */
const Load = ({ code }: { code: string }) => (
  <span title={loadRule(code) || undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
    <LoadSign load={code} />
    {isVehicle(code) ? <EquipmentCode code={code} /> : <span>{loadLabel(code) || truckLabel(code)}</span>}
  </span>
)

/** Each of its vehicles with its number; without numbers every type once */
function Trucks({ s }: { s: Ship }) {
  const all = trucksOf(s)
  const shown = all.filter((v, i) => v.no || all.findIndex(x => x.code === v.code && !x.no) === i)
  return shown.map(({ code, no }, i) => (
    <div key={no || i}>
      {no && <b translate="no">{no} </b>}
      <Load code={code} />
    </div>
  ))
}

/** Everything known about the shipment */
export function ShipFacts({ s, isAdmin, onCarrier }: { s: Ship; isAdmin: boolean; onCarrier: (key: string) => void }) {
  const named = vehiclesOf(s).some(code => truckLabel(code) || isVehicle(code))
  return (
    <div>
      <Row k="Reference" v={s.reference} monoV />
      <Row k="Equipment" v={s.equipment} monoV />
      {isAdmin && <Row k="Organization" v={s.company} />}
      <Row k="Flow" v={<FlowBadge s={s} />} />
      <Row k="Master category" v={s.category} />
      <Row k="Mode of transport" v={motText(s).join(' · ')} words />
      <Row k="Load type" v={s.load ? <Load code={s.load} /> : null} words />
      <Row k="Truck type" v={named ? <Trucks s={s} /> : null} words />
      <Row k={carrierWord(s)} v={s.carrier_name ? <CarrierLink s={s} size={12} onCarrier={onCarrier} /> : null} />
      <Row k="Carrier / LSP" v={s.lsp} />
      <Row k="ETD" v={fmtDate(s.etd)} />
      <Row k="Shipper" v={s.shipper} />
      <Row k="Consignee" v={s.consignee} />
      <Row k="Goods" v={s.goods} />
      <Row k="HS code" v={s.hs_code} monoV />
      <Row k="Packages" v={amount(s.packages)} />
      <Row k="Gross weight" v={amount(s.gross_kg, 'kg')} />
      <Row k="Volume" v={amount(s.cbm, 'm³', 1)} />
      <Row words k="Incoterm" v={incotermLabel(s.incoterm)} />
      <Row k="Value" v={amount(s.value, s.currency || '')} />
      <Row k={s.mode === 'AIR' ? 'AWB' : 'B/L'} v={s.bl_awb} monoV />
      <Row k="Containers" v={s.containers?.join(', ')} monoV />
    </div>
  )
}
