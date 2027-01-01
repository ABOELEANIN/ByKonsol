// The lines of a shipment in the lists and cards of My MAP (owner, 29 December 2026), each on its own: number, equipment,
// shipper, consignee, route, storage, demurrage.
import { MODULE_COLORS } from '@/shared/lib/modules'
import { MODULE_ICONS } from '@/shared/ui/iconMap'
import { AppIcon } from '@/shared/ui/PageIcon'
import { DIR_LABEL, type Ship } from '../../lib/mapLib'

const line = { fontSize: 12, color: 'var(--byk-sub)', marginTop: 1, overflowWrap: 'anywhere' } as const

/** Its equipment, on the line under the number: (2/CNDYGP-20ST, 1/CNDYGP-40HC) */
export const EquipmentLine = ({ s, size = 12 }: { s: Ship; size?: number }) =>
  s.equipment ? (
    <div translate="no" style={{ ...line, fontSize: size, fontWeight: 600 }}>
      {s.equipment}
    </div>
  ) : null

const Party = ({ word, name }: { word: string; name: string | null }) =>
  name ? (
    <div style={line}>
      <span>{word}</span>:{' '}
      <span translate="no" style={{ color: 'var(--byk-text)', fontWeight: 600 }}>
        {name}
      </span>
    </div>
  ) : null

/** Who sends the goods, and under it who receives them */
export const PartyLines = ({ s }: { s: Ship }) => (
  <>
    <Party word="Shipper" name={s.shipper} />
    <Party word="Consignee" name={s.consignee} />
  </>
)

/** The flow of a shipment as its badge: FIN, FOU, LIN or LOU. A sample can have none: then the words say which way it goes. */
export function FlowBadge({ s }: { s: Ship }) {
  const color = MODULE_COLORS[s.module ?? ''] ?? 'var(--byk-sub)'
  return (
    <span
      translate={s.module ? 'no' : undefined}
      style={{
        ...{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 3, padding: '0 5px', borderRadius: 4 },
        ...{ color, border: `1px solid ${color}`, fontSize: 11, fontWeight: 700, lineHeight: 1.5 },
      }}
    >
      {s.module && MODULE_ICONS[s.module] && <AppIcon name={MODULE_ICONS[s.module]} size={14} />}
      {s.module || DIR_LABEL[s.direction]}
    </span>
  )
}
