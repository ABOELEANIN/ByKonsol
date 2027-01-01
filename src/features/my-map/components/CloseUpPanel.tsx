// My MAP: the panel beside the close-up of one carrier or place.
import { FromTo } from '@/shared/ui/FromTo'
import { useEffect, useRef } from 'react'
import type { Ship, Carrier } from '../lib/mapLib'
import { EquipmentLine, FlowBadge, PartyLines } from './ship/lines'
import { KIND_LABEL, KIND_COLOR, font, mono, fmtDate, fmtNum } from '../lib/mapLib'
import { Grip, panelBody, panelBox } from './details/frame'
import ShipCard from './ShipCard'
import { ShipUnits, unitsShown } from './ship/ShipUnits'
import { PortDaysLine } from './ship/ShipPortDays'
import { PLACE_COLOR, PLACE_LABEL } from '../lib/map-helpers'
import { statusOf } from '../lib/shipCard'
import { press } from '@/shared/ui/press'

const MOVING: Record<string, [string, string]> = {
  FLIGHT: ['Airborne', 'On the ground'],
  TRUCK: ['On the road', 'Parked'],
}
const movingWord = (kind: string, moving: boolean) => (MOVING[kind] || ['Under way', 'In port'])[moving ? 0 : 1]

/** Where a carrier comes from, where it goes, and whether it moves */
function CarrierLine({ c }: { c: Carrier }) {
  const moving = c.state === 'UNDERWAY'
  return (
    <div style={{ fontSize: 12, color: 'var(--byk-sub)', marginTop: 3, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <span translate="no" style={{ color: 'var(--byk-text)' }}>
        <FromTo from={c.from || c.from_code} to={c.to || c.to_code} />
      </span>
      <span style={{ color: moving ? '#22C55E' : 'var(--byk-sub)', fontWeight: 600 }}>
        {movingWord(c.kind, moving)}
      </span>
      <span>
        ETA <span translate="no">{fmtDate(c.eta)}</span>
      </span>
      {c.operator && <span translate="no">{c.operator}</span>}
      {c.ident && (
        <span translate="no" style={{ fontFamily: mono }}>
          {c.ident}
        </span>
      )}
    </div>
  )
}

type Place = { name: string; kind: string } | null
type HeadProps = { carrier: Carrier | null; place: Place; color: string; narrow: boolean; onBack: () => void }
function Head({ carrier: c, place, color, narrow, onBack }: HeadProps) {
  const [label, name] = c ? [KIND_LABEL[c.kind], c.name] : [PLACE_LABEL[place?.kind || ''] || '', place?.name]
  return (
    <div
      style={{
        padding: narrow ? '4px 14px 10px' : '12px 14px',
        borderBottom: '1px solid var(--byk-border)',
        borderTop: narrow ? undefined : `3px solid ${color}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, letterSpacing: '0.1em', color, fontWeight: 700 }}>{label.toUpperCase()}</span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            color: '#0EA5E9',
            border: '1px solid #0EA5E9',
            borderRadius: 3,
            padding: '0 5px',
          }}
        >
          CLOSE-UP
        </span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to map"
          title="Back to map"
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--byk-sub)',
            fontSize: 18,
            cursor: 'pointer',
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>
      <div translate="no" style={{ fontSize: 18, fontWeight: 800, color: 'var(--byk-text)', marginTop: 2 }}>
        {name}
      </div>
      {c && <CarrierLine c={c} />}
    </div>
  )
}

const Stat = ({ label, v }: { label: string; v: string }) => (
  <div
    style={{
      background: 'var(--byk-bg)',
      border: '1px solid var(--byk-border)',
      borderRadius: 7,
      padding: '6px 8px',
      minWidth: 0,
    }}
  >
    <div style={{ fontSize: 10, color: 'var(--byk-sub)' }}>{label}</div>
    <div
      translate="no"
      style={{
        fontSize: 14,
        fontWeight: 800,
        color: 'var(--byk-text)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {v}
    </div>
  </div>
)

/** What all the shipments are worth, for each currency */
function valueText(ships: Ship[]) {
  const values: Record<string, number> = {}
  ships.forEach(s => {
    if (s.value != null) values[s.currency || ''] = (values[s.currency || ''] || 0) + Number(s.value)
  })
  const each = Object.keys(values).map(k => `${fmtNum(values[k])} ${k}`)
  return each.join(' · ') || '—'
}

function Totals({ ships }: { ships: Ship[] }) {
  const sum = (f: (s: Ship) => number | null | undefined) => ships.reduce((a, s) => a + (Number(f(s)) || 0), 0)
  const volume = sum(s => s.cbm)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginBottom: 12 }}>
      <Stat label="Shipments" v={fmtNum(ships.length)} />
      <Stat label="Packages" v={fmtNum(sum(s => s.packages))} />
      <Stat label="Gross weight" v={`${fmtNum(sum(s => s.gross_kg))} kg`} />
      <Stat label="Volume" v={`${fmtNum(volume, 1)} m³`} />
      <Stat label="Containers" v={fmtNum(sum(s => (s.containers || []).length))} />
      <Stat label="Value" v={valueText(ships)} />
    </div>
  )
}

/** Packages, weight, volume and containers of one shipment, as far as they are known */
function Measures({ s }: { s: Ship }) {
  const boxes = (s.containers || []).length
  return (
    <div
      style={{
        display: 'flex',
        gap: 10,
        flexWrap: 'wrap',
        fontSize: 11,
        color: 'var(--byk-sub)',
        marginTop: 3,
      }}
    >
      {s.packages != null && (
        <span>
          <span translate="no">{fmtNum(s.packages)}</span> <span>Packages</span>
        </span>
      )}
      {s.gross_kg != null && <span translate="no">{fmtNum(s.gross_kg)} kg</span>}
      {s.cbm != null && <span translate="no">{fmtNum(s.cbm, 1)} m³</span>}
      {boxes > 0 && (
        <span>
          <span translate="no">{boxes}</span> <span>Containers</span>
        </span>
      )}
    </div>
  )
}

type RowProps = {
  s: Ship
  on: boolean
  col: string
  selRef: React.RefObject<HTMLDivElement | null>
  carrier: Carrier | null
  isAdmin: boolean
  now: number
  onSel: (ref: string | null) => void
  unit: number | null
}
/** One shipment; the chosen one is unfolded */
function CargoRow({ s, on, col, selRef, carrier, isAdmin, now, onSel, unit }: RowProps) {
  const st = statusOf(s)
  return (
    <div
      ref={on ? selRef : undefined}
      style={{
        border: `1px solid ${on ? col : 'var(--byk-border)'}`,
        borderRadius: 8,
        marginBottom: 7,
        overflow: 'hidden',
        background: on ? col + '12' : undefined,
      }}
    >
      <div
        {...press(() => onSel(on ? null : s.reference))}
        className="byk-mm-row"
        style={{ padding: '8px 9px', cursor: 'pointer', borderInlineStart: `5px solid ${col}` }}
      >
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span translate="no" style={{ fontWeight: 700, fontSize: 13, color: 'var(--byk-text)' }}>
            {s.reference}
          </span>
          <FlowBadge s={s} />
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 11, color: st.color, fontWeight: 600 }}>{st.label}</span>
        </div>
        <EquipmentLine s={s} />
        {s.acid && (
          <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
            ACID <span translate="no">{s.acid}</span>
          </div>
        )}
        {s.ucr && (
          <div style={{ fontFamily: mono, fontSize: 11, color: 'var(--byk-sub)' }}>
            UCRD <span translate="no">{s.ucr}</span>
          </div>
        )}
        <PartyLines s={s} />
        <div translate="no" style={{ fontSize: 12, color: 'var(--byk-text)', marginTop: 1 }}>
          {s.goods}
        </div>
        <Measures s={s} />
        <PortDaysLine s={s} />
      </div>
      {on && (
        <div style={{ padding: '4px 10px 10px' }}>
          <ShipUnits s={s} chosen={unit} />
          <ShipCard
            s={s}
            box={unit == null ? null : unitsShown(s)[unit]?.no}
            carrier={carrier}
            isAdmin={isAdmin}
            now={now}
            onCarrier={() => undefined}
          />
        </div>
      )}
    </div>
  )
}

function Hint({ empty, chosen }: { empty: boolean; chosen: boolean }) {
  if (empty)
    return (
      <div style={{ fontSize: 13, color: 'var(--byk-sub)', padding: '8px 0' }}>No cargo of yours here right now.</div>
    )
  if (chosen) return null
  return (
    <div style={{ fontSize: 11, color: 'var(--byk-sub)', marginBottom: 6 }}>Click a shipment to light up its cargo</div>
  )
}

export function CloseUpPanel({
  carrier,
  place,
  ships,
  colors,
  cargoSel,
  unitSel,
  isAdmin,
  now,
  onSel,
  onBack,
  narrow,
  min,
  onMin,
}: {
  carrier: Carrier | null
  place: Place
  ships: Ship[]
  colors: Record<string, string>
  cargoSel: string | null
  unitSel: number | null
  isAdmin: boolean
  now: number
  onSel: (ref: string | null) => void
  onBack: () => void
  narrow: boolean
  min: boolean
  onMin: (m: boolean) => void
}) {
  const c = carrier
  const color = c ? KIND_COLOR[c.kind] : PLACE_COLOR[place?.kind || ''] || PLACE_COLOR.SITE
  const selRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cargoSel && selRef.current) selRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [cargoSel])
  return (
    <div style={panelBox(narrow, min)}>
      {narrow && <Grip min={min} onMin={onMin} color={color} />}
      <Head carrier={c} place={place} color={color} narrow={narrow} onBack={onBack} />
      <div style={panelBody(narrow, min)}>
        <Totals ships={ships} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '2px 0 6px' }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--byk-text)' }}>
            {c ? 'CARGO ON BOARD' : 'CARGO AT THIS PLACE'}
          </span>
          <span style={{ flex: 1 }} />
          {cargoSel && (
            <button
              type="button"
              onClick={() => onSel(null)}
              style={{
                background: 'transparent',
                border: '1px solid var(--byk-border)',
                color: 'var(--byk-sub)',
                borderRadius: 5,
                fontSize: 11,
                padding: '2px 7px',
                cursor: 'pointer',
                fontFamily: font,
              }}
            >
              Show all cargo
            </button>
          )}
        </div>
        <Hint empty={!ships.length} chosen={!!cargoSel} />
        {ships.map(s => (
          <CargoRow
            key={s.id}
            s={s}
            on={cargoSel === s.reference}
            col={colors[s.reference]}
            selRef={selRef}
            {...{ carrier, isAdmin, now, onSel, unit: unitSel }}
          />
        ))}
      </div>
    </div>
  )
}
