import { DIR_LABEL, fmtDate, fmtNum, MODE_LABEL, type Ship } from '../../lib/mapLib'
import { CarrierLink, carrierWord, Row } from './parts'

/** Everything known about the shipment */
export function ShipFacts({ s, isAdmin, onCarrier }: { s: Ship; isAdmin: boolean; onCarrier: (key: string) => void }) {
  return (
    <div>
      <Row k="Reference" v={s.reference} monoV />
      {isAdmin && <Row k="Organization" v={s.company} />}
      <Row k="Flow" v={`${s.module || ''} · ${DIR_LABEL[s.direction]} · ${MODE_LABEL[s.mode]}`} />
      <Row k={carrierWord(s)} v={s.carrier_name ? <CarrierLink s={s} size={12} onCarrier={onCarrier} /> : null} />
      <Row k="Carrier / LSP" v={s.lsp} />
      <Row k="ETD" v={fmtDate(s.etd)} />
      <Row k="Shipper" v={s.shipper} />
      <Row k="Consignee" v={s.consignee} />
      <Row k="Goods" v={s.goods} />
      <Row k="HS code" v={s.hs_code} monoV />
      <Row k="Packages" v={s.packages != null ? fmtNum(s.packages) : null} />
      <Row k="Gross weight" v={s.gross_kg != null ? `${fmtNum(s.gross_kg)} kg` : null} />
      <Row k="Volume" v={s.cbm != null ? `${fmtNum(s.cbm, 1)} m³` : null} />
      <Row k="Incoterm" v={s.incoterm} />
      <Row k="Value" v={s.value != null ? `${fmtNum(s.value)} ${s.currency || ''}` : null} />
      <Row k={s.mode === 'AIR' ? 'AWB' : 'B/L'} v={s.bl_awb} monoV />
      <Row k="Containers" v={s.containers && s.containers.length ? s.containers.join(', ') : null} monoV />
    </div>
  )
}
