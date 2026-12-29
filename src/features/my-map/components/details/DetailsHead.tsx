import { AppIcon } from '@/shared/ui/PageIcon'
import { font, KIND_LABEL, mono, type Carrier, type Ship } from '../../lib/mapLib'
import { EquipmentLine, FlowBadge } from '../ship/lines'
import { PLACE_LABEL, placeKind, type Sel } from '../../lib/map-helpers'

type Place = { name: string; kind: string }

/** What is chosen: its kind and its name */
function namesOf(sel: Sel, one: Ship | null, c: Carrier | null, place: Place | null) {
  if (sel?.type === 'place' && place)
    return { kindLabel: PLACE_LABEL[placeKind(place.kind, place.name)] || '', title: place.name }
  if (sel?.type === 'carrier' && c) return { kindLabel: KIND_LABEL[c.kind], title: c.name }
  return { kindLabel: 'Shipment', title: one?.reference ?? '' }
}

/** A close-up needs a place; a shipment may have none yet */
const hasPlace = (sel: Sel, one: Ship | null) => sel?.type !== 'ship' || one?.lat != null

/** The flow of a shipment, and what is not real: a sample, or a place that was worked out */
const Marks = ({ one, c }: { one: Ship | null; c: Carrier | null }) => (
  <>
    {one && <FlowBadge s={one} />}
    {(one?.is_sample || c?.is_sample) && <Mark text="SAMPLE" color="#F59E0B" />}
    {c?.estimated && <Mark text="ESTIMATED" color="#0EA5E9" />}
  </>
)

/** The customs number of the shipment: ACID for an import, UCRD for an export */
const CustomsNo = ({ name, no }: { name: string; no: string }) => (
  <div style={{ marginTop: 4, fontSize: 12, color: 'var(--byk-sub)' }}>
    <span>{name}</span>{' '}
    <span translate="no" style={{ fontFamily: mono, color: 'var(--byk-text)', fontSize: 13, letterSpacing: '0.04em' }}>
      {no}
    </span>
  </div>
)

/** Under the shipment number: its equipment, then its customs number */
const Numbers = ({ s }: { s: Ship }) => (
  <>
    <EquipmentLine s={s} size={14} />
    {s.acid && <CustomsNo name="ACID" no={s.acid} />}
    {s.ucr && <CustomsNo name="UCRD" no={s.ucr} />}
  </>
)

export function DetailsHead({
  sel,
  one,
  carrier: c,
  place,
  color,
  narrow,
  onClose,
  onCloseUp,
}: {
  sel: Sel
  one: Ship | null
  carrier: Carrier | null
  place: Place | null
  color: string
  narrow: boolean
  onClose: () => void
  onCloseUp?: () => void
}) {
  const { kindLabel, title } = namesOf(sel, one, c, place)
  return (
    <div
      style={{
        padding: narrow ? '4px 14px 10px' : '12px 14px',
        borderBottom: '1px solid var(--byk-border)',
        borderTop: narrow ? undefined : `3px solid ${color}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, letterSpacing: '0.1em', color, fontWeight: 700 }}>{kindLabel.toUpperCase()}</span>
        <Marks one={one} c={c} />
        <span style={{ flex: 1 }} />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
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
        {title}
      </div>
      {one && <Numbers s={one} />}
      {onCloseUp && hasPlace(sel, one) && <CloseUpButton color={color} onOpen={onCloseUp} />}
    </div>
  )
}

const Mark = ({ text, color }: { text: string; color: string }) => (
  <span
    style={{ fontSize: 10, fontWeight: 700, color, border: `1px solid ${color}`, borderRadius: 3, padding: '0 5px' }}
  >
    {text}
  </span>
)

const CloseUpButton = ({ color, onOpen }: { color: string; onOpen: () => void }) => (
  <button
    type="button"
    onClick={onOpen}
    style={{
      marginTop: 10,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 7,
      border: 'none',
      borderRadius: 7,
      padding: '7px 12px',
      cursor: 'pointer',
      fontFamily: font,
      fontSize: 12,
      fontWeight: 700,
      background: color,
      color: '#04111A',
    }}
  >
    <AppIcon name="map-close-up" size={18} on="light" />
    Close-up view
  </button>
)
